// Read-only data access for the dashboard. Reads our DB only (no secrets, no Alpaca calls from the browser path).
import { getDb } from '../db/pool';
import { getActiveRules } from '../rules/store';

export const START_EQUITY = 100_000;
export const TOTAL_UNITS = 10_000; // unitised fund accounting: NAV/unit starts at $10

export async function latest() {
  const db = await getDb();
  const [t] = await db.query<{ equity: number; cash: number; at: Date; spy_price: number | null }>('SELECT equity, cash, at, spy_price FROM equity_ticks ORDER BY id DESC LIMIT 1');
  const equity = t ? Number(t.equity) : START_EQUITY;
  const [hb] = await db.query<{ at: Date | null }>("SELECT max(coalesce(finished_at, started_at)) at FROM run_log WHERE status='ok'");
  const [cnt] = await db.query<{ done: string; open: string; wins: string }>("SELECT count(*) FILTER (WHERE status='closed') done, count(*) FILTER (WHERE status IN ('open','closing','submitted')) open, count(*) FILTER (WHERE status='closed' AND pnl>0) wins FROM trades WHERE dry_run=false");
  const { rules, version } = await getActiveRules(db);
  return { equity, cash: t ? Number(t.cash) : START_EQUITY, asOf: t?.at ?? null, heartbeat: hb?.at ?? null, done: Number(cnt.done), open: Number(cnt.open), wins: Number(cnt.wins), rules, version, dryRun: (process.env.DRY_RUN ?? 'true').toLowerCase() !== 'false' };
}

export async function curve() {
  const db = await getDb();
  const rows = await db.query<{ at: Date; equity: number; spy_price: number | null }>('SELECT at, equity, spy_price FROM equity_ticks ORDER BY at');
  const step = Math.max(1, Math.ceil(rows.length / 300));
  const pts = rows.filter((_, i) => i % step === 0 || i === rows.length - 1);
  const spy0 = pts.find((p) => p.spy_price)?.spy_price ?? null;
  return pts.map((p) => ({ t: new Date(p.at).getTime(), v: Number(p.equity), spy: spy0 && p.spy_price ? (Number(p.spy_price) / Number(spy0)) * START_EQUITY : null }));
}

export async function trades(limit = 500) {
  const db = await getDb();
  return db.query<any>("SELECT id, ticker, qty, status, reason, source_id, source_url, event_type, rule_version, entry_price, entry_at, exit_price, exit_at, exit_reason, to_char(exit_deadline,'YYYY-MM-DD') exit_deadline, pnl, return_pct, spy_return_pct, stop_price, target_price FROM trades WHERE dry_run=false AND status NOT IN ('planned') ORDER BY created_at DESC LIMIT $1", [limit]);
}
export async function dryRunCount() { const db = await getDb(); return Number((await db.query<{ n: string }>('SELECT count(*) n FROM trades WHERE dry_run=true'))[0].n); }

export async function rejected(limit = 80) {
  const db = await getDb();
  return db.query<any>(`SELECT c.id, c.ticker, c.decision, c.reasons, c.created_at, c.rule_version, e.headline, e.source_url, j.confidence, j.materiality
    FROM candidates c JOIN events e ON e.id=c.event_id LEFT JOIN judgments j ON j.id=c.judgment_id WHERE c.decision IN ('rejected','pending') ORDER BY c.id DESC LIMIT $1`, [limit]);
}
export async function trust() {
  const db = await getDb();
  return {
    now: await db.query<any>("SELECT source_id, event_type, alpha, beta FROM source_trust ORDER BY source_id, event_type"),
    history: await db.query<any>("SELECT at, source_id, event_type, outcome, trust, note FROM source_trust_history WHERE event_type='*' ORDER BY id DESC LIMIT 40"),
  };
}
export async function ruleHistory() { const db = await getDb(); return db.query<any>('SELECT version, rules, effective_at, source_email_id, interpretation, created_by FROM rules_config ORDER BY version DESC LIMIT 30'); }
export async function emails() { const db = await getDb(); return db.query<any>('SELECT received_at, from_addr, subject, tier, auth_result, action, action_detail, rule_version FROM emails ORDER BY id DESC LIMIT 60'); }
export async function costs() { const db = await getDb(); return db.query<any>('SELECT day, gemini_calls, input_tokens, output_tokens, actual_usd, equivalent_usd, hosting_usd FROM daily_cost ORDER BY day DESC LIMIT 14'); }
export async function runs() { const db = await getDb(); return db.query<any>('SELECT job, status, detail, error, started_at FROM run_log ORDER BY id DESC LIMIT 25'); }
export async function geminiToday() {
  const db = await getDb();
  return db.query<any>("SELECT pt_day, purpose, count(*) calls, sum(CASE WHEN ok THEN 0 ELSE 1 END) failed FROM gemini_usage GROUP BY pt_day, purpose ORDER BY pt_day DESC, purpose LIMIT 12");
}
export async function family(id: number) {
  const db = await getDb();
  const [f] = await db.query<{ id: number; name: string; units: number }>('SELECT id, name, units FROM families WHERE id=$1', [id]);
  const units = f ? Number(f.units) : TOTAL_UNITS / 14;
  const { equity } = await latest();
  const nav = equity / TOTAL_UNITS, nav0 = START_EQUITY / TOTAL_UNITS;
  return { id, name: f?.name ?? `Family ${id}`, units, share: units / TOTAL_UNITS, nav, nav0, value: units * nav, invested: units * nav0 };
}

export async function activity(limit = 10) {
  const db = await getDb();
  return db.query<any>(`SELECT * FROM (
      SELECT c.created_at at, 'decision' kind, c.ticker || ' — ' || c.decision title, left(array_to_string(c.reasons, '; '), 180) detail, e.source_url url FROM candidates c JOIN events e ON e.id = c.event_id
      UNION ALL SELECT t.created_at, 'trade', t.ticker || ' — ' || t.status, left(t.reason, 180), t.source_url FROM trades t WHERE t.dry_run = false
      UNION ALL SELECT m.received_at, 'email', m.tier || ' email — ' || m.action, left(coalesce(m.subject,''), 120), NULL FROM emails m
    ) x ORDER BY at DESC LIMIT $1`, [limit]);
}
