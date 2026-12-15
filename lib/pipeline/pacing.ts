// Pacing toward 20 completed trades WITHOUT forcing bad ones: may lower min_score a little, never below the hard floor.
import type { Db } from '../db/pool';
import type { RuleSet } from '../rules/config';

export const TARGET_TRADES = 20;
export interface Pacing { minScore: number; lowered: boolean; note: string; completed: number; open: number; sessionsLeft: number }

export async function pacing(db: Db, rules: RuleSet, sessionsLeft: number): Promise<Pacing> {
  const [c] = await db.query<{ done: string; open: string }>("SELECT count(*) FILTER (WHERE status='closed') done, count(*) FILTER (WHERE status IN ('open','closing','submitted')) open FROM trades WHERE dry_run=false");
  const completed = Number(c.done), open = Number(c.open);
  const need = Math.max(0, TARGET_TRADES - completed - open);
  const capacity = Math.max(1, sessionsLeft) * 4; // realistic good ideas per session
  const over = need / capacity;
  let minScore = rules.min_score, lowered = false, note = `On pace: ${completed} completed + ${open} open of ${TARGET_TRADES} target; ${sessionsLeft} session(s) left.`;
  if (over > 1) {
    minScore = Math.max(rules.min_score_floor, rules.min_score - 0.05 * Math.ceil((over - 1) / 0.5));
    lowered = minScore < rules.min_score;
    note = lowered
      ? `Behind pace (${completed} completed + ${open} open of ${TARGET_TRADES}, ${sessionsLeft} session(s) left): min_score lowered from ${rules.min_score} to ${minScore} (hard floor ${rules.min_score_floor}). No trade is made without a news-based reason.`
      : `Behind pace (${completed} completed + ${open} open of ${TARGET_TRADES}) but min_score is already at its floor ${rules.min_score_floor}; the system will NOT force trades. The ${TARGET_TRADES}-trade target may not be reached.`;
  }
  return { minScore, lowered, note, completed, open, sessionsLeft };
}
