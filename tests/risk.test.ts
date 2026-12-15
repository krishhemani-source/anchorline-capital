import { describe, it, expect } from 'vitest';
import { evaluateEntry, bracketLevels, type EntryInput } from '@/lib/risk/engine';
import { DEFAULT_RULES, checkBound } from '@/lib/rules/config';
import { exitDeadline, isExitDue } from '@/lib/risk/tradingDays';

const base: EntryInput = {
  ticker: 'AAPL', price: 200, score: 0.6, equity: 100_000, cash: 100_000,
  heldTickers: [], openCount: 0, newEntriesToday: 0, exitedTodayTickers: [], rules: DEFAULT_RULES,
};
const run = (o: Partial<EntryInput> = {}) => evaluateEntry({ ...base, ...o });

describe('position sizing', () => {
  it('caps at 10% of equity with whole shares', () => {
    const d = run();
    expect(d.approved).toBe(true);
    expect(d.shares).toBe(50); // 10,000 / 200
    expect(d.notional).toBeLessThanOrEqual(10_000);
  });
  it('rounds down to whole shares', () => {
    const d = run({ price: 333 });
    expect(d.shares).toBe(30); // floor(10000/333)
    expect(Number.isInteger(d.shares)).toBe(true);
  });
  it('uses current equity, not the starting $100k', () => {
    expect(run({ equity: 120_000, cash: 120_000 }).shares).toBe(60);
    expect(run({ equity: 80_000, cash: 80_000 }).shares).toBe(40);
  });
});

describe('cash rules', () => {
  it('never uses margin: sized from cash minus buffer', () => {
    const d = run({ equity: 100_000, cash: 12_000 }); // buffer 10k -> only 2k spendable
    expect(d.shares).toBe(10);
    expect(12_000 - d.notional).toBeGreaterThanOrEqual(10_000);
  });
  it('rejects when cash is at or below the buffer', () => {
    expect(run({ cash: 10_000 }).approved).toBe(false);
    expect(run({ cash: 0 }).approved).toBe(false);
    expect(run({ cash: -500 }).approved).toBe(false); // already negative cash
  });
  it('projected cash always stays >= buffer across many inputs', () => {
    for (let cash = 0; cash <= 100_000; cash += 777) {
      for (const price of [5, 17.3, 99, 250, 1234]) {
        const d = run({ cash, price });
        if (d.approved) expect(cash - d.notional).toBeGreaterThanOrEqual(10_000 - 1e-6);
      }
    }
  });
});

describe('guards', () => {
  it('kill switch blocks entries', () => expect(run({ rules: { ...DEFAULT_RULES, kill_switch: true } }).approved).toBe(false));
  it('banned ticker blocked (case-insensitive)', () => expect(run({ rules: { ...DEFAULT_RULES, banned_tickers: ['aapl'] } }).approved).toBe(false));
  it('banned sector blocked', () => expect(run({ sector: 'Banks', rules: { ...DEFAULT_RULES, banned_sectors: ['banks'] } }).approved).toBe(false));
  it('allow-list enforced', () => {
    expect(run({ rules: { ...DEFAULT_RULES, allowed_tickers: ['MSFT'] } }).approved).toBe(false);
    expect(run({ rules: { ...DEFAULT_RULES, allowed_tickers: ['AAPL'] } }).approved).toBe(true);
  });
  it('no doubling up, no same-day re-entry', () => {
    expect(run({ heldTickers: ['AAPL'] }).approved).toBe(false);
    expect(run({ exitedTodayTickers: ['AAPL'] }).approved).toBe(false);
  });
  it('max open positions and daily entries', () => {
    expect(run({ openCount: 8 }).approved).toBe(false);
    expect(run({ newEntriesToday: 6 }).approved).toBe(false);
  });
  it('score below min_score and price below min_price rejected, with reasons', () => {
    const a = run({ score: 0.1 }); expect(a.approved).toBe(false); expect(a.reasons[0]).toMatch(/min_score/);
    const b = run({ price: 3 }); expect(b.approved).toBe(false); expect(b.reasons[0]).toMatch(/min_price/);
  });
  it('rejects when budget buys less than one share', () => expect(run({ price: 20_000 }).approved).toBe(false));
});

describe('bracket levels', () => {
  it('4% stop and 6% target', () => expect(bracketLevels(100, DEFAULT_RULES)).toEqual({ stop: 96, target: 106 }));
});

describe('safety floor', () => {
  it('rejects a 30% position cap', () => expect(checkBound('max_position_pct', 0.3)).not.toBeNull());
  it('rejects holding 10 days', () => expect(checkBound('max_hold_trading_days', 10)).not.toBeNull());
  it('accepts tightening', () => {
    expect(checkBound('max_position_pct', 0.05)).toBeNull();
    expect(checkBound('max_hold_trading_days', 2)).toBeNull();
  });
});

describe('trading-day deadline (entry day = day 1)', () => {
  // Fri 11 Dec ... Wed 16 Dec 2026 (weekend skipped)
  const cal = ['2026-12-11', '2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-21'];
  it('Mon entry, 3 days -> Wed', () => expect(exitDeadline('2026-12-14', 3, cal)).toBe('2026-12-16'));
  it('Thu entry skips the weekend -> Mon', () => expect(exitDeadline('2026-12-17', 3, cal)).toBe('2026-12-21'));
  it('Fri entry, 3 days -> Tue next week', () => expect(exitDeadline('2026-12-11', 3, cal)).toBe('2026-12-15'));
  it('isExitDue', () => { expect(isExitDue('2026-12-15', '2026-12-16')).toBe(false); expect(isExitDue('2026-12-16', '2026-12-16')).toBe(true); });
  it('throws on a non-trading entry date', () => expect(() => exitDeadline('2026-12-12', 3, cal)).toThrow());
});
