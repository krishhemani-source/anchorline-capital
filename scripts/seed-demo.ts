// LOCAL DEMO ONLY. Refuses to run against anything but a throwaway PGlite database.
import { makeDb } from '../lib/db/pool';
import { ensureFamilies } from '../lib/pipeline/eod';
import { getActiveRules } from '../lib/rules/store';
const url = process.env.DATABASE_URL ?? '';
if (!url.startsWith('pglite:')) { console.error('seed-demo only runs on pglite:'); process.exit(1); }
const db = await makeDb(url);
await getActiveRules(db); await ensureFamilies(db);
for (let i = 0; i < 60; i++) await db.query("INSERT INTO equity_ticks (at, equity, cash, spy_price) VALUES (now() - ($1 || ' minutes')::interval, $2, $3, $4)", [String((60 - i) * 60), 100000 + Math.sin(i / 7) * 600 + i * 25, 62000, 600 + i * 0.1]);
await db.query("INSERT INTO trades (id,ticker,qty,status,reason,source_id,source_url,event_type,rule_version,entry_price,entry_at,exit_price,exit_at,exit_reason,pnl,return_pct,spy_return_pct,dry_run) VALUES ('d1','ACME',50,'closed','EPS beat consensus by 17% and guidance was raised. Key fact: \"Q3 EPS of $2.10\". Source: sec_edgar.','sec_edgar','https://www.sec.gov/','earnings',1,200,now()-interval '30 hours',212,now()-interval '5 hours','target',600,0.06,0.004,false),('d2','BETA',80,'open','Navy awarded a $500M contract, about 8% of annual revenue.','alpaca_news','https://example.com/n','contract',1,50,now()-interval '3 hours',NULL,NULL,NULL,NULL,NULL,NULL,false)");
await db.query("UPDATE trades SET exit_deadline=current_date+2, stop_price=48, target_price=53 WHERE id='d2'");
await db.query("INSERT INTO sources (id,name,kind) VALUES ('sec_edgar','x','filing'),('alpaca_news','y','newswire') ON CONFLICT DO NOTHING");
await db.query("INSERT INTO source_trust (source_id,event_type,alpha,beta) VALUES ('sec_edgar','*',7,2),('alpaca_news','*',4,4)");
await db.query("INSERT INTO source_trust_history (source_id,trade_id,outcome,alpha,beta,trust,note) VALUES ('sec_edgar','d1','win',7,2,0.778,'ACME: return 6.00% vs SPY 0.40% -> win')");
const [n] = await db.query<{ id: number }>("INSERT INTO news_items (source_id,external_id,url,headline,published_at) VALUES ('alpaca_news','x','https://example.com/z','Gamma jumps on analyst upgrade',now()) RETURNING id");
const [e] = await db.query<{ id: number }>("INSERT INTO events (ticker,event_type,headline,snippet,primary_item_id,source_id,source_url,published_at) VALUES ('GAMMA','analyst_action','Gamma jumps on analyst upgrade','s',$1,'alpaca_news','https://example.com/z',now()) RETURNING id", [n.id]);
await db.query("INSERT INTO candidates (event_id,ticker,decision,reasons,rule_version) VALUES ($1,'GAMMA','rejected',ARRAY['already priced in: +9.0% since the news (limit 3.0%)'],1)", [e.id]);
await db.query("INSERT INTO emails (message_id,from_addr,subject,received_at,tier,auth_result,action,action_detail) VALUES ('<1>','anand@family.example','Go all in on NVDA',now(),'other','dmarc=- dkim=- spf=-','ignored','sender anand@family.example is not the official sender'),('<2>','squad_1@pg27.mesaschool.co','Reduce risk',now(),'official','dmarc=pass dkim=pass spf=pass','applied','max_position_pct: 0.1 -> 0.05')");
await db.query("INSERT INTO daily_cost (day,gemini_calls,input_tokens,output_tokens,equivalent_usd) VALUES (current_date,9,21000,4000,0.0163)");
await db.query("INSERT INTO run_log (job,status,detail,finished_at) VALUES ('scan','ok','{\"events\":3}',now()),('trade','ok','{}',now())");
console.log('seeded');
process.exit(0);
