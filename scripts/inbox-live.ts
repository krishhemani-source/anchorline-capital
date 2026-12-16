// Live inbox rehearsal: REAL Gmail IMAP read + real Gemini + real reply emails, but a throwaway in-memory DB. Places no orders.
// Run with OFFICIAL_SENDER overridden on the command line to the tester's own address.
import { makeDb } from '../lib/db/pool';
import { runInbox } from '../lib/pipeline/inbox';
import { fetchGmail } from '../lib/email/imap';
import { sendEmail } from '../lib/email/sender';
const mask = (a: string) => a.replace(/^(.).*(@.*)$/, '$1***$2');
const db = await makeDb('pglite:memory');
const sum = await runInbox(db, { fetch: fetchGmail, send: sendEmail, now: new Date() });
console.log('SUMMARY', JSON.stringify(sum));
for (const e of await db.query<any>('SELECT from_addr, subject, tier, auth_result, action, rule_version, left(action_detail,200) d FROM emails ORDER BY received_at')) console.log(`- ${mask(e.from_addr)} | "${e.subject}" | tier=${e.tier} | ${e.auth_result} | action=${e.action} v=${e.rule_version}\n    ${e.d ?? ''}`);
const r = await db.query<any>("SELECT version, created_by, rules->>'max_position_pct' p FROM rules_config ORDER BY version");
console.log('RULE VERSIONS:', r.map((x: any) => `v${x.version}(${x.created_by}) max_pos=${x.p}`).join(' -> '));
process.exit(0);
