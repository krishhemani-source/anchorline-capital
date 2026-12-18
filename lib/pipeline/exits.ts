// Exits are PURE CODE: they never depend on Gemini. Time exit, end-of-pilot flatten, close_all_now.
import type { Db } from '../db/pool';
import type { Broker } from '../alpaca/broker';
import { etDate } from '../time';
import { isExitDue } from '../risk/tradingDays';
import { AlpacaError } from '../alpaca/client';
import { getActiveRules } from '../rules/store';

export const EXIT_WINDOW_MIN = 45; // on the deadline day, start selling this long before the close

export interface ExitSummary { checked: number; exited: string[]; errors: string[]; skipped?: string }

export async function runExits(db: Db, b: Broker, now: Date): Promise<ExitSummary> {
  const sum: ExitSummary = { checked: 0, exited: [], errors: [] };
  const clock = await b.clock();
  if (!clock.is_open) return { ...sum, skipped: 'market closed' };
  const today = etDate(now);
  const minsToClose = (new Date(clock.next_close).getTime() - now.getTime()) / 60_000;
  const pilotEnd = process.env.PILOT_END?.trim();
  const [kv] = await db.query<{ value: unknown }>("SELECT value FROM kv WHERE key='close_all_now'");
  const closeAll = kv?.value === true || kv?.value === 'true';
  const [bk] = await db.query<{ value: unknown }>("SELECT value FROM kv WHERE key='ban_existing'");
  const banExisting = bk?.value === true || bk?.value === 'true';
  const { rules } = await getActiveRules(db);

  // a failed exit order must be retried, not forgotten
  for (const t of await db.query<{ id: string; exit_order_id: string | null }>("SELECT id, exit_order_id FROM trades WHERE status='closing' AND dry_run=false")) {
    const eo = t.exit_order_id ? await b.orderById(t.exit_order_id).catch(() => null) : null;
    if (!eo || ['canceled', 'expired', 'rejected'].includes(eo.status)) await db.query("UPDATE trades SET status='open' WHERE id=$1", [t.id]);
  }

  const open = await db.query<{ id: string; ticker: string; sector: string | null; exit_deadline: string; entry_date: string; protect_order_id: string | null }>(
    "SELECT id, ticker, sector, protect_order_id, to_char(exit_deadline,'YYYY-MM-DD') exit_deadline, to_char(entry_date,'YYYY-MM-DD') entry_date FROM trades WHERE status='open' AND dry_run=false");
  sum.checked = open.length;
  for (const t of open) {
    let reason: string | null = null;
    if (closeAll) reason = 'close_all_now';
    else if (banExisting && (rules.banned_tickers.map((x) => x.toUpperCase()).includes(t.ticker.toUpperCase()) || (t.sector && rules.banned_sectors.some((b) => b.length > 2 && t.sector!.toLowerCase().includes(b.toLowerCase()))))) reason = 'rule_change (ticker/sector now banned)';
    else if (today > t.exit_deadline) reason = 'time_exit (overdue)';
    else if (isExitDue(today, t.exit_deadline) && minsToClose <= EXIT_WINDOW_MIN) reason = 'time_exit (3-trading-day limit)';
    else if (pilotEnd && today >= pilotEnd && minsToClose <= EXIT_WINDOW_MIN) reason = 'end_of_pilot_flatten';
    if (!reason) continue;
    try {
      const entry = await b.orderByClientId(t.id);
      for (const leg of entry?.legs ?? []) if (!['filled', 'canceled', 'expired', 'rejected'].includes(leg.status)) await b.cancelOrder(leg.id).catch(() => {}); // free the shares
      if (t.protect_order_id) { const po = await b.orderById(t.protect_order_id).catch(() => null); if (po && !['filled', 'canceled', 'expired', 'rejected'].includes(po.status)) await b.cancelOrder(po.id).catch(() => {}); }
      const o = await b.closePosition(t.ticker);
      await db.query("UPDATE trades SET status='closing', exit_order_id=$2, exit_reason=$3 WHERE id=$1", [t.id, o.id, reason]);
      sum.exited.push(`${t.ticker} (${reason})`);
    } catch (e) {
      if (e instanceof AlpacaError && e.status === 404) continue; // position already gone: reconcile will record how
      sum.errors.push(`${t.ticker}: ${e instanceof Error ? e.message : e}`);
    }
  }
  if (!sum.errors.length) for (const k of ['close_all_now', 'ban_existing']) await db.query('DELETE FROM kv WHERE key=$1', [k]); // one-shot flags, cleared once exits are issued
  return sum;
}
