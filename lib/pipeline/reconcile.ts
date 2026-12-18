// Alpaca is the source of truth. Sync our trade rows with Alpaca's actual orders/fills/positions. Idempotent.
import type { Db } from '../db/pool';
import type { Broker } from '../alpaca/broker';
import type { Order } from '../alpaca/client';
import { exitDeadline } from '../risk/tradingDays';
import { getActiveRules } from '../rules/store';
import { etDate } from '../time';

export interface Reconciled { filled: number; closed: number; cancelled: number; orphans: string[]; protected: string[]; protectErrors: string[] }
const WORKING = ['new', 'accepted', 'pending_new', 'held', 'partially_filled', 'pending_replace', 'accepted_for_bidding'];
const num = (v: string | null | undefined) => (v == null ? null : Number(v));
export async function spyPrice(b: Broker): Promise<number | null> {
  try { return (await b.snapshots(['SPY'])).SPY?.latestTrade?.p ?? null; } catch { return null; }
}

export async function tradingDays(b: Broker, from: Date, daysAhead = 20): Promise<string[]> {
  const s = new Date(from.getTime() - 10 * 86400_000).toISOString().slice(0, 10);
  const e = new Date(from.getTime() + daysAhead * 86400_000).toISOString().slice(0, 10);
  return (await b.calendar(s, e)).map((d) => d.date);
}

export async function reconcile(db: Db, b: Broker, now: Date): Promise<Reconciled> {
  const out: Reconciled = { filled: 0, closed: 0, cancelled: 0, orphans: [], protected: [], protectErrors: [] };
  const positions = await b.positions();
  const { rules } = await getActiveRules(db);
  const pilotEnd = process.env.PILOT_END?.trim();
  const trades = await db.query<Record<string, any>>("SELECT * FROM trades WHERE dry_run=false AND status IN ('submitted','open','closing')");
  let days: string[] | null = null;
  for (const t of trades) {
    const o = await b.orderByClientId(t.id);
    if (!o) continue;
    const legs: Order[] = o.legs ?? [];
    if (t.status === 'submitted') {
      if (o.status === 'filled' && o.filled_avg_price) {
        days ??= await tradingDays(b, now);
        const fillAt = new Date(o.filled_at ?? now);
        const entryDate = etDate(fillAt);
        let dl = exitDeadline(entryDate, rules.max_hold_trading_days, days);
        if (pilotEnd && pilotEnd < dl) dl = pilotEnd; // everything is flat by the last pilot day
        const tp = legs.find((l) => l.type === 'limit' || l.limit_price), sl = legs.find((l) => l.type === 'stop' || l.stop_price);
        await db.query("UPDATE trades SET status='open', entry_price=$2, entry_at=$3, entry_date=$4, exit_deadline=$5, stop_price=$6, target_price=$7, spy_entry_price=$8 WHERE id=$1",
          [t.id, Number(o.filled_avg_price), fillAt, entryDate, dl, num(sl?.stop_price), num(tp?.limit_price), await spyPrice(b)]);
        out.filled++;
      } else if (['canceled', 'expired', 'rejected'].includes(o.status)) {
        await db.query("UPDATE trades SET status='cancelled', exit_reason=$2 WHERE id=$1", [t.id, `entry order ${o.status}`]);
        out.cancelled++;
      }
    } else {
      // open or closing: did a bracket leg or our own exit order fill?
      const filledLeg = legs.find((l) => l.status === 'filled' && l.filled_avg_price);
      let exitO: Order | null = filledLeg ?? null;
      let reason = filledLeg ? (filledLeg.type === 'stop' || filledLeg.stop_price ? 'stop' : 'target') : '';
      if (!exitO && t.exit_order_id) {
        const eo = await b.orderById(t.exit_order_id).catch(() => null);
        if (eo?.status === 'filled' && eo.filled_avg_price) { exitO = eo; reason = t.exit_reason ?? 'time_exit'; }
      }
      let protectO: Order | null = null;
      if (t.protect_order_id) protectO = await b.orderById(t.protect_order_id).catch(() => null);
      if (!exitO && protectO) {
        const pf = (protectO.legs ?? []).find((l) => l.status === 'filled' && l.filled_avg_price);
        if (pf) { exitO = pf; reason = pf.type === 'stop' || pf.stop_price ? 'stop' : 'target'; }
        else if (protectO.status === 'filled' && protectO.filled_avg_price) { exitO = protectO; reason = 'target'; }
      }
      if (!exitO && t.status === 'open' && t.stop_price && t.target_price) {
        // The position must always have a working stop/target. Bracket legs can lapse (day orders) or be cancelled: re-protect.
        const working = legs.some((l) => WORKING.includes(l.status)) || (protectO != null && (WORKING.includes(protectO.status) || (protectO.legs ?? []).some((l) => WORKING.includes(l.status))));
        const pos = positions.find((x) => x.symbol === t.ticker);
        if (!working && pos && Number(pos.qty) >= 1) {
          try {
            const po = await b.placeOcoSell({ symbol: t.ticker, qty: Math.floor(Number(pos.qty)), clientOrderId: `${t.id}-P${etDate(now).replace(/-/g, '')}`, stop: Number(t.stop_price), target: Number(t.target_price) });
            await db.query('UPDATE trades SET protect_order_id=$2 WHERE id=$1', [t.id, po.id]);
            out.protected.push(t.ticker);
          } catch (e) { out.protectErrors.push(`${t.ticker}: ${e instanceof Error ? e.message.slice(0, 160) : e}`); }
        }
      }
      if (exitO) {
        const px = Number(exitO.filled_avg_price), entry = Number(t.entry_price);
        const spyX = await spyPrice(b);
        await db.query("UPDATE trades SET status='closed', exit_price=$2, exit_at=$3, exit_reason=$4, pnl=$5, return_pct=$6, spy_exit_price=$7, spy_return_pct=$8 WHERE id=$1",
          [t.id, px, new Date(exitO.filled_at ?? now), reason, (px - entry) * t.qty, px / entry - 1, spyX, spyX && t.spy_entry_price ? spyX / Number(t.spy_entry_price) - 1 : null]);
        out.closed++;
      }
    }
  }
  const known = new Set((await db.query<{ ticker: string }>("SELECT ticker FROM trades WHERE status IN ('open','closing','submitted') AND dry_run=false")).map((r) => r.ticker));
  for (const p of positions) if (!known.has(p.symbol)) out.orphans.push(p.symbol);
  return out;
}
