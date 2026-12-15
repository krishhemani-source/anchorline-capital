// Replay: run the real scan pipeline on the last 24h of REAL Alpaca news into a throwaway in-memory DB. Places no orders.
import { makeDb } from '../lib/db/pool';
import { runScan } from '../lib/pipeline/scan';
import { fetchAlpacaNews } from '../lib/news/alpacaNews';
import { fetchEdgar8K } from '../lib/news/edgar';
const db = await makeDb('pglite:memory');
await db.query("INSERT INTO kv (key,value) VALUES ('news_cursor',$1)", [JSON.stringify(new Date(Date.now() - 24 * 3600e3).toISOString())]);
const s = await runScan(db, { fetchAlpaca: (since) => fetchAlpacaNews(since, 6), fetchEdgar: process.env.SEC_USER_AGENT ? fetchEdgar8K : async () => [], marketOpen: false, now: new Date() });
console.log('SUMMARY', JSON.stringify(s));
const u = await db.query<any>('SELECT count(*) calls, sum(input_tokens) i, sum(output_tokens) o FROM gemini_usage');
console.log('GEMINI CALLS USED:', u[0].calls, 'tokens in/out', u[0].i, u[0].o);
const sk = await db.query<any>("SELECT status_reason r, count(*) n FROM news_items WHERE status='skipped' GROUP BY 1 ORDER BY 2 DESC");
console.log('SKIPPED BY REASON:', sk.map((x: any) => `${x.n}× ${x.r}`).join(' | '));
const rows = await db.query<any>("SELECT c.ticker, c.decision, c.reasons, j.direction, j.confidence, j.materiality, j.valid, j.invalid_reason, left(j.reason,160) reason, left(e.headline,90) h FROM candidates c JOIN events e ON e.id=c.event_id JOIN judgments j ON j.id=c.judgment_id ORDER BY j.confidence DESC NULLS LAST");
for (const r of rows) console.log(`${r.ticker.padEnd(6)} ${r.decision.padEnd(9)} ${r.direction} conf=${r.confidence} mat=${r.materiality} | ${r.h}\n         ${r.valid ? r.reason : 'INVALID: ' + r.invalid_reason}`);
process.exit(0);
