// Scan job: ingest -> dedup/pre-filter (code) -> batched Gemini judgment -> candidates. Never places orders.
import type { Db } from '../db/pool';
import type { RawNewsItem, SourceId } from '../news/types';
import { shortlist } from '../news/prefilter';
import { callLlm, GeminiUnavailable, type Transport } from '../gemini/client';
import { JUDGE_SYSTEM, buildPrompt, parseBatch, validateJudgment, type JudgeEvent } from '../gemini/judge';
import { getActiveRules } from '../rules/store';
import { ptDay } from '../gemini/budget';

export interface ScanDeps {
  fetchAlpaca: (sinceIso: string) => Promise<RawNewsItem[]>;
  fetchEdgar: () => Promise<RawNewsItem[]>;
  marketOpen: boolean;
  now: Date;
  transport?: Transport;
  maxPerBatch?: number;
}
export interface ScanSummary { fetched: number; newItems: number; events: number; skipped: number; judged: number; valid: number; longs: number; errors: string[]; geminiNote?: string }

const SOURCES: { id: SourceId; name: string; kind: string; primary: boolean; a: number; b: number }[] = [
  { id: 'sec_edgar', name: 'SEC EDGAR 8-K filings', kind: 'filing', primary: true, a: 6, b: 2 }, // primary source: higher prior (0.75)
  { id: 'alpaca_news', name: 'Alpaca News (Benzinga)', kind: 'newswire', primary: false, a: 4, b: 4 }, // secondary coverage: 0.50
];

export async function ensureSources(db: Db) {
  for (const s of SOURCES) {
    await db.query('INSERT INTO sources (id,name,kind,is_primary) VALUES ($1,$2,$3,$4) ON CONFLICT (id) DO NOTHING', [s.id, s.name, s.kind, s.primary]);
    await db.query("INSERT INTO source_trust (source_id,event_type,alpha,beta) VALUES ($1,'*',$2,$3) ON CONFLICT DO NOTHING", [s.id, s.a, s.b]);
  }
}

export async function runScan(db: Db, d: ScanDeps): Promise<ScanSummary> {
  const sum: ScanSummary = { fetched: 0, newItems: 0, events: 0, skipped: 0, judged: 0, valid: 0, longs: 0, errors: [] };
  await ensureSources(db);
  const { version, rules } = await getActiveRules(db);

  // 1. Ingest (each source isolated: one failing feed never blocks the other)
  const [cur] = await db.query<{ value: string }>("SELECT value FROM kv WHERE key='news_cursor'");
  const since = cur?.value ? new Date(cur.value) : new Date(d.now.getTime() - 18 * 3600_000);
  const fetched: RawNewsItem[] = [];
  for (const [name, fn] of [['alpaca_news', () => d.fetchAlpaca(since.toISOString())], ['sec_edgar', () => d.fetchEdgar()]] as const) {
    try { fetched.push(...(await fn())); } catch (e) { sum.errors.push(`${name}: ${e instanceof Error ? e.message : e}`); }
  }
  sum.fetched = fetched.length;
  for (const it of fetched) {
    const r = await db.query('INSERT INTO news_items (source_id, external_id, url, headline, summary, tickers, published_at) VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (source_id, external_id) DO NOTHING RETURNING id',
      [it.source, it.externalId, it.url, it.headline, it.summary, it.tickers, it.publishedAt]);
    if (r.length) sum.newItems++;
  }
  if (!sum.errors.some((e) => e.startsWith('alpaca_news'))) {
    await db.query("INSERT INTO kv (key,value) VALUES ('news_cursor',$1) ON CONFLICT (key) DO UPDATE SET value=$1, updated_at=now()", [JSON.stringify(new Date(d.now.getTime() - 10 * 60_000).toISOString())]);
  }

  // 2. Pre-filter in code. Process every row still 'new' (so a crashed run is picked up next time)
  const rows = await db.query<{ id: number; source_id: SourceId; external_id: string; url: string; headline: string; summary: string; tickers: string[]; published_at: Date }>(
    "SELECT id, source_id, external_id, url, headline, summary, tickers, published_at FROM news_items WHERE status='new' ORDER BY published_at DESC LIMIT 400");
  const items: RawNewsItem[] = rows.map((r) => ({ dbId: r.id, source: r.source_id, externalId: r.external_id, url: r.url, headline: r.headline, summary: r.summary, tickers: r.tickers, publishedAt: new Date(r.published_at) }));
  const { keep, skipped } = shortlist(items, { now: d.now, freshMinutes: d.marketOpen ? 60 : 18 * 60, maxCandidates: 40 });
  const skippedIds = new Set<number>();
  for (const s of skipped) {
    if (s.reason.startsWith('over per-run cap')) continue; // not rejected: stays 'new' and is reconsidered next run (until it goes stale)
    for (const m of s.cluster.members) { skippedIds.add(m.dbId!); await db.query("UPDATE news_items SET status='skipped', status_reason=$2 WHERE id=$1 AND status='new'", [m.dbId, s.reason]); }
    sum.skipped++;
  }
  for (const k of keep) {
    const p = k.cluster.primary;
    const snippet = `${p.headline}. ${p.summary}`.trim();
    const ev = await db.query<{ id: number }>('INSERT INTO events (ticker,event_type,headline,snippet,primary_item_id,source_id,source_url,published_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT (ticker, primary_item_id) DO NOTHING RETURNING id',
      [k.cluster.ticker, k.eventType, p.headline, snippet, p.dbId, p.source, p.url, p.publishedAt]);
    for (const m of k.cluster.members) await db.query("UPDATE news_items SET status='clustered', status_reason=$2, event_id=$3 WHERE id=$1", [m.dbId, m.dbId === p.dbId ? 'primary source of event' : 'duplicate of event (same story)', ev[0]?.id ?? null]);
    if (ev.length) sum.events++;
  }

  // 3. Batched judgment. Never send the same event twice (judged flag). Fail safe if Gemini is out.
  const pending = await db.query<{ id: number; ticker: string; event_type: string; snippet: string; source_url: string; published_at: Date }>(
    'SELECT id, ticker, event_type, snippet, source_url, published_at FROM events WHERE judged=false AND published_at > now() - make_interval(hours => $2) ORDER BY published_at DESC LIMIT $1', [d.maxPerBatch ?? Number(process.env.GEMINI_BATCH ?? 12), Number(process.env.EVENT_MAX_AGE_HOURS ?? 18)]);
  if (pending.length) {
    const evs: JudgeEvent[] = pending.map((e) => ({ id: e.id, ticker: e.ticker, eventType: e.event_type, snippet: e.snippet, sourceUrl: e.source_url, publishedAt: new Date(e.published_at).toISOString() }));
    try {
      const res = await callLlm(db, { system: JUDGE_SYSTEM, prompt: buildPrompt(evs), purpose: 'judge' }, { transport: d.transport });
      const arr = parseBatch(res.text);
      // If nothing in the reply matches what we sent (bad JSON, wrong ids, truncated), the batch was NOT judged: keep the events
      // queued for the next run instead of burning them as "missing". Surface a short sample so the cause is visible.
      const matched = arr ? evs.filter((ev) => arr.some((x) => Number((x as { event_id?: unknown })?.event_id) === ev.id)).length : 0;
      if (matched === 0) throw new GeminiUnavailable(`Gemini reply did not match the batch (${arr ? arr.length + ' items, none with a matching event_id' : 'not valid JSON'}): ${res.text.slice(0, 160).replace(/\s+/g, ' ')}`);
      for (const ev of evs) {
        const raw = arr?.find((x) => Number((x as { event_id?: unknown })?.event_id) === ev.id);
        const v = raw === undefined ? ({ ok: false, reason: arr ? 'missing from Gemini response' : 'Gemini output was not valid JSON' } as const) : validateJudgment(raw, ev);
        sum.judged++;
        const j = v.ok ? v.judgment : null;
        const [{ id: jid }] = await db.query<{ id: number }>(
          'INSERT INTO judgments (event_id, model, direction, materiality, confidence, expected_horizon_days, reason, key_fact, valid, invalid_reason, raw, sector, industry) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING id',
          [ev.id, res.model, j?.direction ?? 'none', j?.materiality ?? null, j?.confidence ?? null, j?.expected_horizon_days ?? null, j?.reason ?? null, j?.key_fact ?? null, v.ok, v.ok ? null : v.reason, JSON.stringify(raw ?? null), j?.sector ?? null, j?.industry ?? null]);
        await db.query('UPDATE events SET judged=true WHERE id=$1', [ev.id]);
        if (v.ok) sum.valid++;
        if (j?.direction === 'long') {
          sum.longs++;
          await db.query("INSERT INTO candidates (event_id, judgment_id, ticker, decision, reasons, rule_version) VALUES ($1,$2,$3,'pending','{}',$4)", [ev.id, jid, ev.ticker, version]);
        } else {
          const why = v.ok ? 'Gemini: news not clearly material/positive (direction none)' : `Gemini output discarded: ${v.reason}`;
          await db.query("INSERT INTO candidates (event_id, judgment_id, ticker, decision, reasons, rule_version) VALUES ($1,$2,$3,'rejected',$4,$5)", [ev.id, jid, ev.ticker, [why], version]);
        }
      }
    } catch (e) {
      if (e instanceof GeminiUnavailable) sum.geminiNote = `FAIL-SAFE: ${e.message}. No new entries from these ${pending.length} events until Gemini is back; exits are unaffected.`;
      else throw e;
    }
  }
  void rules; void ptDay;
  return sum;
}
