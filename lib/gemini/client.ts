// Gemini transport with budget check, backoff on 429, fallback model, then fail-safe (throws GeminiUnavailable).
import type { Db } from '../db/pool';
import { canSpend, recordUsage, type Purpose } from './budget';

export class GeminiUnavailable extends Error {}
export interface LlmRequest { system: string; prompt: string; purpose: Purpose }
export interface LlmResult { text: string; model: string; inTok: number; outTok: number }
export type Transport = (model: string, system: string, prompt: string) => Promise<{ text: string; inTok: number; outTok: number }>;

const realTransport: Transport = async (model, system, prompt) => {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) throw new GeminiUnavailable('GEMINI_API_KEY not set');
  const { GoogleGenAI } = await import('@google/genai');
  const ai = new GoogleGenAI({ apiKey: key, httpOptions: { timeout: 90000 } }); // a hung call must not eat the whole job budget
  const r = await ai.models.generateContent({
    model, contents: prompt,
    config: { systemInstruction: system, responseMimeType: 'application/json', temperature: 0 },
  });
  return { text: r.text ?? '', inTok: r.usageMetadata?.promptTokenCount ?? 0, outTok: r.usageMetadata?.candidatesTokenCount ?? 0 };
};

// Word-bounded: a bare /rate/ also matched "generateContent", which hid real errors (bad model, auth, network) behind retries.
const isRate = (m: string) => /\b429\b|RESOURCE_EXHAUSTED|quota|rate[ _-]?limit|too many requests|\b503\b|\b504\b|DEADLINE_EXCEEDED|overloaded|UNAVAILABLE|high demand/i.test(m);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function callLlm(db: Db, req: LlmRequest, o: { transport?: Transport; sleepMs?: number } = {}): Promise<LlmResult> {
  const transport = o.transport ?? realTransport;
  const models = [process.env.GEMINI_MODEL?.trim(), process.env.GEMINI_FALLBACK_MODEL?.trim()].filter((x): x is string => !!x);
  if (!models.length) throw new GeminiUnavailable('GEMINI_MODEL not set');
  let last = '';
  for (const model of models) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const b = await canSpend(db, req.purpose);
      if (!b.ok) throw new GeminiUnavailable(b.reason);
      try {
        const r = await transport(model, req.system, req.prompt);
        await recordUsage(db, { purpose: req.purpose, model, ok: true, inTok: r.inTok, outTok: r.outTok });
        return { text: r.text, model, inTok: r.inTok, outTok: r.outTok };
      } catch (e) {
        last = e instanceof Error ? e.message : String(e);
        await recordUsage(db, { purpose: req.purpose, model, ok: false, status: /\b429\b/.test(last) ? 429 : undefined, error: last });
        if (!isRate(last)) throw new GeminiUnavailable(`Gemini error: ${last.slice(0, 200)}`);
        // Overloaded / deadline errors will not clear in seconds: go straight to the lighter model instead of burning another full timeout.
        if (/\b50[34]\b|DEADLINE_EXCEEDED|overloaded|UNAVAILABLE|high demand/i.test(last)) { await sleep(o.sleepMs ?? 500); break; }
        await sleep(o.sleepMs ?? Number(process.env.GEMINI_BACKOFF_MS ?? 1500) * (attempt + 1)); // 429: back off, retry once, then fall back to the lighter model
      }
    }
  }
  throw new GeminiUnavailable(`Gemini rate-limited on all models: ${last.slice(0, 200)}`);
}
