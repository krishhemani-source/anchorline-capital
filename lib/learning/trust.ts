// Learning: per-source Beta(alpha, beta) trust. Win -> alpha+1, loss -> beta+1. trust = alpha/(alpha+beta).
// A "win" must beat SPY over the same holding period, so a source isn't credited for a rising market.
import type { Db } from '../db/pool';

export const PRIORS: Record<string, [number, number]> = { sec_edgar: [6, 2], alpaca_news: [4, 4] };
export const NEUTRAL_BAND = 0.0005; // |return| under 0.05% = no information

export type Outcome = 'win' | 'loss' | 'neutral';
export function classifyOutcome(ret: number, spyRet: number | null): Outcome {
  if (Math.abs(ret) < NEUTRAL_BAND) return 'neutral';
  return ret > 0 && ret > (spyRet ?? 0) ? 'win' : 'loss';
}

async function bump(db: Db, source: string, eventType: string, outcome: Outcome, tradeId: string, note: string) {
  const [a0, b0] = PRIORS[source] ?? [4, 4];
  await db.query('INSERT INTO source_trust (source_id,event_type,alpha,beta) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING', [source, eventType, a0, b0]);
  if (outcome === 'win') await db.query('UPDATE source_trust SET alpha=alpha+1, updated_at=now() WHERE source_id=$1 AND event_type=$2', [source, eventType]);
  if (outcome === 'loss') await db.query('UPDATE source_trust SET beta=beta+1, updated_at=now() WHERE source_id=$1 AND event_type=$2', [source, eventType]);
  const [r] = await db.query<{ alpha: number; beta: number }>('SELECT alpha, beta FROM source_trust WHERE source_id=$1 AND event_type=$2', [source, eventType]);
  await db.query('INSERT INTO source_trust_history (source_id,event_type,trade_id,outcome,alpha,beta,trust,note) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)', [source, eventType, tradeId, outcome, r.alpha, r.beta, r.alpha / (r.alpha + r.beta), note]);
}

/** Idempotent: each closed real trade teaches the system exactly once. Returns how many trades were learned from. */
export async function learnFromClosedTrades(db: Db): Promise<number> {
  const rows = await db.query<{ id: string; source_id: string; event_type: string; ticker: string; return_pct: number; spy_return_pct: number | null }>(
    `SELECT id, source_id, event_type, ticker, return_pct, spy_return_pct FROM trades t
     WHERE status='closed' AND dry_run=false AND source_id IS NOT NULL AND return_pct IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM source_trust_history h WHERE h.trade_id=t.id)`);
  for (const t of rows) {
    const o = classifyOutcome(Number(t.return_pct), t.spy_return_pct == null ? null : Number(t.spy_return_pct));
    const note = `${t.ticker}: return ${(t.return_pct * 100).toFixed(2)}% vs SPY ${t.spy_return_pct == null ? 'n/a' : (t.spy_return_pct * 100).toFixed(2) + '%'} -> ${o}`;
    await bump(db, t.source_id, '*', o, t.id, note);
    if (t.event_type) await bump(db, t.source_id, t.event_type, o, t.id + ':type', note);
  }
  return rows.length;
}
