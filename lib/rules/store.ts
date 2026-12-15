import type { Db } from '../db/pool';
import { DEFAULT_RULES, type RuleSet } from './config';

export interface ActiveRules { version: number; rules: RuleSet; effectiveAt: Date }

/** Latest rule version (seeds v1 = defaults on first use). Every trade records this version. */
export async function getActiveRules(db: Db): Promise<ActiveRules> {
  let rows = await db.query<{ version: number; rules: Partial<RuleSet>; effective_at: Date }>('SELECT version, rules, effective_at FROM rules_config ORDER BY version DESC LIMIT 1');
  if (!rows.length) {
    await db.query("INSERT INTO rules_config (rules, interpretation, created_by) VALUES ($1, 'Initial defaults', 'system')", [JSON.stringify(DEFAULT_RULES)]);
    rows = await db.query('SELECT version, rules, effective_at FROM rules_config ORDER BY version DESC LIMIT 1');
  }
  const r = rows[0];
  return { version: r.version, rules: { ...DEFAULT_RULES, ...r.rules }, effectiveAt: new Date(r.effective_at) };
}
