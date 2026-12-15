// Deterministic risk engine. Gemini proposes, THIS decides. Pure function: no I/O, fully unit-tested.
import type { RuleSet } from '../rules/config';

export interface EntryInput {
  ticker: string;
  sector?: string | null;
  price: number; // latest price
  score: number; // confidence x materiality x trust
  equity: number; // current account equity (Alpaca)
  cash: number; // settled cash (Alpaca)
  heldTickers: string[];
  openCount: number;
  newEntriesToday: number;
  exitedTodayTickers: string[];
  rules: RuleSet;
}

export interface EntryDecision {
  approved: boolean;
  shares: number;
  notional: number;
  reasons: string[]; // every rule that rejected it (or a note when approved)
}

const reject = (reasons: string[]): EntryDecision => ({ approved: false, shares: 0, notional: 0, reasons });

export function evaluateEntry(i: EntryInput): EntryDecision {
  const r = i.rules;
  const t = i.ticker.toUpperCase();
  const why: string[] = [];

  if (r.kill_switch) why.push('kill_switch is ON: no new entries');
  if (r.banned_tickers.map((x) => x.toUpperCase()).includes(t)) why.push(`${t} is on banned_tickers`);
  if (r.allowed_tickers.length && !r.allowed_tickers.map((x) => x.toUpperCase()).includes(t)) why.push(`${t} is not on allowed_tickers`);
  if (i.sector && r.banned_sectors.some((b) => { const x = b.toLowerCase().trim(), y = i.sector!.toLowerCase(); return x.length > 2 && (y.includes(x) || x.includes(y.trim())); })) why.push(`sector "${i.sector}" is banned`);
  if (i.heldTickers.map((x) => x.toUpperCase()).includes(t)) why.push(`already holding ${t} (no doubling up)`);
  if (i.exitedTodayTickers.map((x) => x.toUpperCase()).includes(t)) why.push(`${t} was exited today (no re-entry)`);
  if (i.openCount >= r.max_open_positions) why.push(`max_open_positions ${r.max_open_positions} reached`);
  if (i.newEntriesToday >= r.max_new_trades_per_day) why.push(`max_new_trades_per_day ${r.max_new_trades_per_day} reached`);
  if (i.score < r.min_score) why.push(`score ${i.score.toFixed(3)} below min_score ${r.min_score}`);
  if (!(i.price >= r.min_price)) why.push(`price ${i.price} below min_price ${r.min_price}`);
  if (!(i.equity > 0) || !(i.price > 0)) why.push('invalid equity or price');
  if (why.length) return reject(why);

  const cap = i.equity * r.max_position_pct; // never more than 10% of CURRENT equity
  const spendable = i.cash - i.equity * r.min_cash_buffer_pct; // CASH ONLY, keep the buffer, never margin
  const budget = Math.min(cap, spendable);
  const shares = Math.floor(budget / i.price); // whole shares
  if (shares < 1) return reject([`budget $${Math.max(0, budget).toFixed(2)} buys less than 1 share at $${i.price}`]);

  const notional = shares * i.price;
  // Re-check invariants on the final numbers (defence in depth).
  if (notional > cap + 1e-6) return reject(['internal: notional exceeds position cap']);
  if (i.cash - notional < i.equity * r.min_cash_buffer_pct - 1e-6) return reject(['internal: order would breach the cash buffer']);
  return { approved: true, shares, notional, reasons: [`approved: ${shares} sh, $${notional.toFixed(2)} (${((notional / i.equity) * 100).toFixed(2)}% of equity)`] };
}

/** Bracket levels from entry price using the rule set. */
export function bracketLevels(entry: number, r: RuleSet) {
  return {
    stop: Math.round(entry * (1 - r.stop_loss_pct) * 100) / 100,
    target: Math.round(entry * (1 + r.take_profit_pct) * 100) / 100,
  };
}
