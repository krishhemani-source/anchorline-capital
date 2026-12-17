// The free Gemini tier is a scarce budget. Count every attempt per PACIFIC day (quota resets at midnight PT).
import type { Db } from '../db/pool';

export type Purpose = 'judge' | 'email' | 'report';
export interface Limits { rpd: number; rpm: number; reserve: number }

export function limits(): Limits {
  const n = (v: string | undefined, d: number) => (v && Number.isFinite(Number(v)) ? Number(v) : d);
  return { rpd: n(process.env.GEMINI_RPD_BUDGET, 15), rpm: n(process.env.GEMINI_RPM, 5), reserve: n(process.env.GEMINI_RESERVE, 5) };
}

export function ptDay(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

export async function canSpend(db: Db, purpose: Purpose, now = new Date(), l = limits()): Promise<{ ok: boolean; reason?: string; used: number }> {
  const [{ n }] = await db.query<{ n: string }>('SELECT count(*) n FROM gemini_usage WHERE pt_day=$1', [ptDay(now)]);
  const used = Number(n);
  // judging may not eat the reserve that email parsing and the report need
  const cap = purpose === 'judge' ? l.rpd - l.reserve : l.rpd;
  if (used >= cap) return { ok: false, used, reason: `daily Gemini budget reached for ${purpose} (${used}/${cap})` };
  const [{ m }] = await db.query<{ m: string }>("SELECT count(*) m FROM gemini_usage WHERE at > $1", [new Date(now.getTime() - 60_000)]);
  if (Number(m) >= l.rpm) return { ok: false, used, reason: `per-minute limit ${l.rpm} reached` };
  return { ok: true, used };
}

export async function recordUsage(db: Db, u: { purpose: Purpose; model: string; ok: boolean; status?: number; inTok?: number; outTok?: number; error?: string }, now = new Date()) {
  await db.query('INSERT INTO gemini_usage (pt_day, purpose, model, ok, status, input_tokens, output_tokens, error) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)',
    [ptDay(now), u.purpose, u.model, u.ok, u.status ?? null, u.inTok ?? 0, u.outTok ?? 0, u.error ? u.error.slice(0, 400) : null]);
}
