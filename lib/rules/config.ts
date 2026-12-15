// Rules are versioned DATA (table rules_config). This file defines the shape, the defaults,
// and the SAFETY FLOOR: hard bounds no email or Gemini output can breach.
import { z } from 'zod';

export const RuleSetSchema = z.object({
  max_position_pct: z.number(),
  min_cash_buffer_pct: z.number(),
  max_hold_trading_days: z.number().int(),
  max_open_positions: z.number().int(),
  max_new_trades_per_day: z.number().int(),
  min_score: z.number(),
  min_score_floor: z.number(), // pacing may lower min_score, never below this
  stop_loss_pct: z.number(),
  take_profit_pct: z.number(),
  priced_in_move_pct: z.number(),
  min_price: z.number(),
  min_avg_dollar_volume: z.number(),
  banned_tickers: z.array(z.string()),
  allowed_tickers: z.array(z.string()), // empty = no allow-list
  banned_sectors: z.array(z.string()),
  kill_switch: z.boolean(),
  report_time_utc: z.string(),
});
export type RuleSet = z.infer<typeof RuleSetSchema>;

export const DEFAULT_RULES: RuleSet = {
  max_position_pct: 0.1,
  min_cash_buffer_pct: 0.1,
  max_hold_trading_days: 3,
  max_open_positions: 8,
  max_new_trades_per_day: 6,
  min_score: 0.35,
  min_score_floor: 0.2,
  stop_loss_pct: 0.04,
  take_profit_pct: 0.06,
  priced_in_move_pct: 0.03,
  min_price: 5,
  min_avg_dollar_volume: 20_000_000,
  banned_tickers: [],
  allowed_tickers: [],
  banned_sectors: [],
  kill_switch: false,
  report_time_utc: '13:30',
};

// Safety floor. Tightening (smaller position, bigger buffer, shorter hold) is always accepted;
// anything outside these bounds is rejected with an explanation.
export const BOUNDS = {
  max_position_pct: { min: 0.005, max: 0.1 }, // the pilot's 10% cap is itself the ceiling
  min_cash_buffer_pct: { min: 0.05, max: 0.9 },
  max_hold_trading_days: { min: 1, max: 3 }, // pilot rule: sold within 3 trading days
  max_open_positions: { min: 1, max: 12 },
  max_new_trades_per_day: { min: 0, max: 12 },
  min_score: { min: 0.1, max: 0.95 },
  stop_loss_pct: { min: 0.005, max: 0.1 },
  take_profit_pct: { min: 0.005, max: 0.3 },
} as const;

export type BoundKey = keyof typeof BOUNDS;

/** Returns null if ok, else a plain-language reason it was rejected. */
export function checkBound(key: string, value: unknown): string | null {
  if (!(key in BOUNDS)) return null;
  const b = BOUNDS[key as BoundKey];
  if (typeof value !== 'number' || !Number.isFinite(value)) return `${key} must be a number`;
  if (value < b.min || value > b.max) return `${key}=${value} is outside the allowed safety range ${b.min}–${b.max}`;
  return null;
}
