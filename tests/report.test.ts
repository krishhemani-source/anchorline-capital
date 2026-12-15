import { describe, it, expect, beforeEach } from 'vitest';
import { makeDb, type Db } from '@/lib/db/pool';
import { runReport } from '@/lib/pipeline/report';
import { pacing } from '@/lib/pipeline/pacing';
import { DEFAULT_RULES } from '@/lib/rules/config';

const now = new Date('2026-12-16T13:40:00Z');
const broker: any = { account: async () => ({ equity: '101000', cash: '90000', last_equity: '100500' }), calendar: async (s: string) => (s === '2026-12-19' ? [] : [{ date: s, open: '09:30', close: '16:00' }]) };
let db: Db; const sent: any[] = []; const send = async (m: any) => { sent.push(m); };
beforeEach(async () => { db = await makeDb('pglite:memory'); sent.length = 0; process.env.OFFICIAL_SENDER = 'squad_1@pg27.mesaschool.co'; process.env.DASHBOARD_URL = 'https://dash.test'; delete process.env.REPORT_TO; });

describe('daily report', () => {
  it('on a quiet day says nothing was done and why, with the dashboard link', async () => {
    await db.query("INSERT INTO candidates (event_id, ticker, decision, reasons) VALUES (1,'AAA','rejected',ARRAY['already priced in: +9.0% since the news'])");
    expect(await runReport(db, broker, send, now)).toMatch(/sent/);
    const m = sent[0];
    expect(m.to).toBe('squad_1@pg27.mesaschool.co'); expect(m.subject).toMatch(/Report for Wed 16 Dec 2026/);
    expect(m.text).toMatch(/No trades were made/); expect(m.text).toMatch(/No trades planned, because/); expect(m.text).toMatch(/priced in/); expect(m.text).toMatch(/https:\/\/dash.test/);
    expect(m.text).toMatch(/Completed trades: 0 of 20/); expect(m.html).toMatch(/<a href="https:\/\/dash.test"/);
  });
  it('sends once per day even if the job runs repeatedly or concurrently', async () => {
    await Promise.all([runReport(db, broker, send, now), runReport(db, broker, send, now)]); await runReport(db, broker, send, now);
    expect(sent).toHaveLength(1);
  });
  it('waits for the configured time and skips days with no US session', async () => {
    expect(await runReport(db, broker, send, new Date('2026-12-16T09:00:00Z'))).toMatch(/not yet/);
    expect(await runReport(db, broker, send, new Date('2026-12-19T14:00:00Z'))).toMatch(/no US trading session/);
    expect(sent).toHaveLength(0);
  });
  it('a failed send releases the claim so the next run retries', async () => {
    await expect(runReport(db, broker, async () => { throw new Error('smtp down'); }, now)).rejects.toThrow();
    await runReport(db, broker, send, now); expect(sent).toHaveLength(1);
  });
  it('lists trades with reason + news link, ignored emails with reasons, and learning', async () => {
    await db.query("INSERT INTO trades (id,ticker,source_id,source_url,event_type,reason,rule_version,status,qty,entry_price,entry_at,exit_price,exit_at,exit_reason,pnl,return_pct,spy_return_pct,dry_run) VALUES ('t','ACME','sec_edgar','https://sec.test/x','earnings','EPS beat by 17%. Key fact.',1,'closed',10,100,now()-interval '3 hours',106,now()-interval '1 hour','target',60,0.06,0.001,false)");
    await db.query("INSERT INTO emails (message_id,from_addr,subject,tier,action,action_detail) VALUES ('<a>','anand@x.test','Go all in','other','ignored','sender is not the official sender')");
    await db.query("INSERT INTO source_trust (source_id,event_type,alpha,beta) VALUES ('sec_edgar','*',7,2)");
    await runReport(db, broker, send, now);
    expect(sent[0].text).toMatch(/SOLD ACME[\s\S]*https:\/\/sec.test\/x/); expect(sent[0].text).toMatch(/IGNORED: from anand@x.test/); expect(sent[0].text).toMatch(/sec_edgar: trust 0.78/);
    expect((await db.query<any>('SELECT reported FROM emails'))[0].reported).toBe(true);
  });
});

describe('pacing', () => {
  it('lowers min_score when behind, never below the floor, and says so', async () => {
    const p = await pacing(db, DEFAULT_RULES, 1);
    expect(p.lowered).toBe(true); expect(p.minScore).toBeGreaterThanOrEqual(DEFAULT_RULES.min_score_floor); expect(p.note).toMatch(/lowered|NOT force/);
    const q = await pacing(db, DEFAULT_RULES, 1); expect(q.minScore).toBe(DEFAULT_RULES.min_score_floor);
  });
  it('does not touch min_score when on pace', async () => expect((await pacing(db, DEFAULT_RULES, 10)).lowered).toBe(false));
});
