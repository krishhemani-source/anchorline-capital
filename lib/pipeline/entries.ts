// Entries: candidates from the scan -> code filters -> risk engine (final say) -> bracket order. Idempotent.
import type { Db } from '../db/pool';
import type { Broker } from '../alpaca/broker';
import { evaluateEntry, bracketLevels } from '../risk/engine';
import { getActiveRules } from '../rules/store';
import { etDate, zonedToUtc } from '../time';
import { pacing } from './pacing';

export const ENTRY_DELAY_MIN = 12; // let the open settle
export const NO_ENTRY_LAST_MIN = 30; // no new entries in the last half hour
const EXCHANGES = new Set(['NYSE', 'NASDAQ', 'AMEX', 'ARCA', 'BATS']);
const CAPACITY = /max_open_positions|max_new_trades_per_day|buys less than 1 share|cash buffer/;

export const isDryRun = () => (process.env.DRY_RUN ?? 'true').toLowerCase() !== 'false';

export interface EntrySummary { considered: number; placed: string[]; rejected: number; waiting?: string; errors: string[]; dryRun: boolean }

export async function runEntries(db: Db, b: Broker, now: Date): Promise<EntrySummary> {
  const dry = isDryRun();
  const sum: EntrySummary = { considered: 0, placed: [], rejected: 0, errors: [], dryRun: dry };
  const clock = await b.clock();
  if (!clock.is_open) return { ...sum, waiting: 'market closed' };
  const today = etDate(now);
  const cal = (await b.calendar(today, today))[0];
  const openAt = cal ? zonedToUtc(cal.date, cal.open) : null;
  if (openAt && now.getTime() < openAt.getTime() + ENTRY_DELAY_MIN * 60_000) return { ...sum, waiting: `waiting for the open to settle (entries from open+${ENTRY_DELAY_MIN} min)` };
  if ((new Date(clock.next_close).getTime() - now.getTime()) / 60_000 < NO_ENTRY_LAST_MIN) return { ...sum, waiting: 'too close to the close for new entries' };

  const active = await getActiveRules(db);
  const version = active.version;
  const pilotEnd = process.env.PILOT_END?.trim();
  const left = pilotEnd ? (await b.calendar(today, pilotEnd)).length : 3;
  const pace = await pacing(db, active.rules, left);
  const rules = { ...active.rules, min_score: pace.minScore };
  await db.query("INSERT INTO kv (key,value) VALUES ('pacing_note',$1) ON CONFLICT (key) DO UPDATE SET value=$1, updated_at=now()", [JSON.stringify(pace.note)]);
  const acct = await b.account();
  const equity = Number(acct.equity);
  const pending = Number((await db.query<{ s: string }>("SELECT coalesce(sum(est_cost),0) s FROM trades WHERE status='submitted' AND dry_run=false"))[0].s);
  const cash = Number(acct.cash) - pending; // cash only, minus entries still working
  const posSyms = (await b.positions()).map((p) => p.symbol);

  const cands = await db.query<Record<string, any>>(
    `SELECT c.id, c.event_id, c.judgment_id, c.ticker, e.event_type, e.source_id, e.source_url, e.published_at, j.confidence, j.materiality, j.reason, j.key_fact, j.sector, j.industry,
            coalesce((SELECT alpha/(alpha+beta) FROM source_trust st WHERE st.source_id=e.source_id AND st.event_type='*'),0.5) trust
     FROM candidates c JOIN events e ON e.id=c.event_id JOIN judgments j ON j.id=c.judgment_id
     WHERE c.decision='pending' ORDER BY c.created_at`);
  const scored = cands.map((c) => ({ ...c, score: Number(c.confidence) * Number(c.materiality) * Number(c.trust) }) as any).sort((a: any, z: any) => z.score - a.score) as any[];

  const reject = async (c: { id: number }, reasons: string[]) => { await db.query("UPDATE candidates SET decision='rejected', reasons=$2, rule_version=$3 WHERE id=$1", [c.id, reasons, version]); sum.rejected++; };
  const hold = async (c: { id: number }, reasons: string[]) => { await db.query('UPDATE candidates SET reasons=$2, rule_version=$3 WHERE id=$1', [c.id, reasons, version]); };

  for (const c of scored) {
    sum.considered++;
    const ageH = (now.getTime() - new Date(c.published_at).getTime()) / 3.6e6;
    if (ageH > 24) { await reject(c, [`expired: news is ${ageH.toFixed(0)}h old`]); continue; }
    if (acct.trading_blocked) { await hold(c, ['account trading_blocked']); continue; }
    if (cash < 0) { await hold(c, ['cash is negative: no entries until cash is restored (never use margin)']); continue; }
    try {
      const asset = await b.asset(c.ticker);
      if (!asset || !asset.tradable || asset.status !== 'active' || asset.class !== 'us_equity' || !EXCHANGES.has(asset.exchange)) { await reject(c, [`not tradable on a major US exchange (${asset ? `${asset.exchange}, tradable=${asset.tradable}` : 'unknown asset'})`]); continue; }
      const snap = (await b.snapshots([c.ticker]))[c.ticker];
      const price = snap?.latestTrade?.p;
      if (!price) { await hold(c, ['no live price yet']); continue; }
      // liquidity: average daily dollar volume (SIP, falling back to IEX which sees ~4% of volume)
      let bars = await b.bars(c.ticker, 20, 'sip').catch(() => null); let scale = 1;
      if (!bars?.length) { bars = await b.bars(c.ticker, 20, 'iex'); scale = 25; }
      const adv = bars.length ? (bars.reduce((s, x) => s + x.c * x.v, 0) / bars.length) * scale : 0;
      if (adv < rules.min_avg_dollar_volume) { await reject(c, [`avg daily dollar volume $${(adv / 1e6).toFixed(1)}M below floor $${(rules.min_avg_dollar_volume / 1e6).toFixed(0)}M`]); continue; }
      // already priced in? reference = last close if the news pre-dates today's open, else today's open
      const published = new Date(c.published_at);
      const ref = openAt && published < openAt ? snap?.prevDailyBar?.c : snap?.dailyBar?.o;
      if (ref) {
        const move = price / ref - 1;
        if (move > rules.priced_in_move_pct) { await reject(c, [`already priced in: +${(move * 100).toFixed(1)}% since the news (limit ${(rules.priced_in_move_pct * 100).toFixed(1)}%)`]); continue; }
      }
      const [{ n: openN }] = await db.query<{ n: string }>("SELECT count(*) n FROM trades WHERE status IN ('submitted','open','closing') AND dry_run=false");
      const [{ n: todayN }] = await db.query<{ n: string }>("SELECT count(*) n FROM trades WHERE dry_run=false AND status<>'cancelled' AND to_char(created_at AT TIME ZONE 'America/New_York','YYYY-MM-DD')=$1", [today]);
      const exited = (await db.query<{ ticker: string }>("SELECT ticker FROM trades WHERE exit_at IS NOT NULL AND to_char(exit_at AT TIME ZONE 'America/New_York','YYYY-MM-DD')=$1", [today])).map((r) => r.ticker);
      const held = [...new Set([...posSyms, ...(await db.query<{ ticker: string }>("SELECT ticker FROM trades WHERE status IN ('submitted','open','closing') AND dry_run=false")).map((r) => r.ticker)])];
      const sector = `${c.sector ?? ''} ${c.industry ?? ''}`.trim();
      const d = evaluateEntry({ ticker: c.ticker, sector, price, score: c.score, equity, cash, heldTickers: held, openCount: Number(openN), newEntriesToday: Number(todayN), exitedTodayTickers: exited, rules });
      if (!d.approved) { if (d.reasons.some((r) => CAPACITY.test(r))) await hold(c, d.reasons); else await reject(c, d.reasons); continue; }

      const tradeId = `AC-${c.event_id}-${c.ticker}`;
      const lv = bracketLevels(price, rules);
      const reason = `${c.reason} Key fact: "${c.key_fact}". Source: ${c.source_id} (${c.source_url}). Score ${c.score.toFixed(2)} (conf ${Number(c.confidence).toFixed(2)} x materiality ${Number(c.materiality).toFixed(2)} x source trust ${Number(c.trust).toFixed(2)}).`;
      const ins = await db.query("INSERT INTO trades (id, ticker, event_id, judgment_id, source_id, source_url, event_type, reason, rule_version, status, qty, stop_price, target_price, dry_run, est_cost, sector, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17) ON CONFLICT (id) DO NOTHING RETURNING id",
        [tradeId, c.ticker, c.event_id, c.judgment_id, c.source_id, c.source_url, c.event_type, reason, version, dry ? 'dry_run' : 'planned', d.shares, lv.stop, lv.target, dry, d.notional, sector || null, now]);
      if (!ins.length) { await db.query("UPDATE candidates SET decision='accepted', reasons=$2 WHERE id=$1", [c.id, ['trade already exists: ' + tradeId]]); continue; }
      await db.query("UPDATE candidates SET decision='accepted', reasons=$2, rule_version=$3 WHERE id=$1", [c.id, [...d.reasons, dry ? 'DRY_RUN: no order sent' : `trade ${tradeId}`], version]);
      if (dry) { sum.placed.push(`${c.ticker} x${d.shares} (dry run)`); continue; }
      try {
        const existing = await b.orderByClientId(tradeId); // idempotent: never double-submit
        const o = existing ?? (await b.placeBracketBuy({ symbol: c.ticker, qty: d.shares, clientOrderId: tradeId, stop: lv.stop, target: lv.target }));
        await db.query("UPDATE trades SET status='submitted', entry_order_id=$2 WHERE id=$1", [tradeId, o.id]);
        sum.placed.push(`${c.ticker} x${d.shares}`);
      } catch (e) {
        await db.query("UPDATE trades SET status='rejected', exit_reason=$2 WHERE id=$1", [tradeId, `order failed: ${e instanceof Error ? e.message.slice(0, 200) : e}`]);
        sum.errors.push(`${c.ticker}: ${e instanceof Error ? e.message : e}`);
      }
    } catch (e) {
      sum.errors.push(`${c.ticker}: ${e instanceof Error ? e.message : e}`); // fail safe: no order for this candidate
    }
  }
  return sum;
}
