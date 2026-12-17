// The daily report is assembled by CODE from the DB (no LLM): every statement is traceable to a row.
import type { Db } from '../db/pool';
import type { Broker } from '../alpaca/broker';
import { getActiveRules } from '../rules/store';
import { TARGET_TRADES } from '../pipeline/pacing';

const START = 100_000;
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const usd = (n: number) => (n < 0 ? '-' : '') + '$' + Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const pct = (n: number) => (n >= 0 ? '+' : '') + (n * 100).toFixed(2) + '%';
const short = (s: string, n = 320) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
const dt = (d: Date) => d.toUTCString().slice(5, 22) + ' UTC';

export interface Built { subject: string; text: string; html: string; emailIds: number[] }

export async function buildReport(db: Db, b: Broker, now: Date): Promise<Built> {
  const [last] = await db.query<{ sent_at: Date }>('SELECT sent_at FROM reports_sent WHERE body_text IS NOT NULL ORDER BY sent_at DESC LIMIT 1');
  const since = last ? new Date(last.sent_at) : new Date(now.getTime() - 36 * 3600_000);
  const acct = await b.account();
  const equity = Number(acct.equity), prev = Number(acct.last_equity) || equity;
  const { rules, version } = await getActiveRules(db);
  const dash = process.env.DASHBOARD_URL?.trim() || '(dashboard link not configured)';

  const [cnt] = await db.query<{ done: string; open: string }>("SELECT count(*) FILTER (WHERE status='closed') done, count(*) FILTER (WHERE status IN ('open','closing','submitted')) open FROM trades WHERE dry_run=false");
  const done = Number(cnt.done);
  const buys = await db.query<any>("SELECT * FROM trades WHERE dry_run=false AND status NOT IN ('cancelled','rejected') AND coalesce(entry_at, created_at) >= $1 ORDER BY created_at", [since]);
  const sells = await db.query<any>("SELECT * FROM trades WHERE dry_run=false AND status='closed' AND exit_at >= $1 ORDER BY exit_at", [since]);
  const open = await db.query<any>("SELECT *, to_char(exit_deadline,'Dy DD Mon') dl FROM trades WHERE dry_run=false AND status IN ('open','closing','submitted') ORDER BY created_at");
  const cands = await db.query<any>("SELECT c.ticker, j.reason, e.source_url FROM candidates c JOIN judgments j ON j.id=c.judgment_id JOIN events e ON e.id=c.event_id WHERE c.decision='pending' ORDER BY c.id DESC LIMIT 6");
  const rej = await db.query<{ r: string; n: string }>("SELECT reasons[1] r, count(*) n FROM candidates WHERE decision='rejected' AND created_at >= $1 GROUP BY 1 ORDER BY 2 DESC LIMIT 6", [since]);
  const [scan] = await db.query<{ items: string; events: string; judged: string }>("SELECT (SELECT count(*) FROM news_items WHERE fetched_at >= $1) items, (SELECT count(*) FROM events WHERE created_at >= $1) events, (SELECT count(*) FROM judgments WHERE created_at >= $1) judged", [since]);
  const rulech = await db.query<any>("SELECT version, interpretation, effective_at FROM rules_config WHERE created_by='email' AND effective_at >= $1 ORDER BY version", [since]);
  const emails = await db.query<any>("SELECT id, from_addr, subject, action, action_detail, excerpt FROM emails WHERE reported=false AND tier='other' ORDER BY id");
  const applied = await db.query<any>("SELECT id, subject, action, action_detail FROM emails WHERE reported=false AND tier='official' AND action<>'pending' ORDER BY id");
  const trust = await db.query<any>("SELECT source_id, alpha, beta FROM source_trust WHERE event_type='*' ORDER BY source_id");
  const moves = await db.query<any>("SELECT note, outcome, trust FROM source_trust_history WHERE event_type='*' AND at >= $1 ORDER BY id", [since]);
  const [cost] = await db.query<any>('SELECT * FROM daily_cost ORDER BY day DESC LIMIT 1');
  const [pace] = await db.query<{ value: string }>("SELECT value FROM kv WHERE key='pacing_note'");
  const failsafe = await db.query<{ detail: string }>("SELECT detail FROM run_log WHERE job='scan' AND detail LIKE '%FAIL-SAFE%' AND started_at >= $1 ORDER BY id DESC LIMIT 1", [since]);
  const errs = await db.query<{ job: string; n: string }>("SELECT job, count(*) n FROM run_log WHERE status='error' AND started_at >= $1 GROUP BY job", [since]);

  const dayStr = now.toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' }).replace(',', '');
  const subject = `Anchorline pilot — Report for ${dayStr}`;
  const traded = buys.length + sells.length > 0;

  // 1. summary
  const summary = `Portfolio ${usd(equity)}: ${usd(equity - prev)} (${pct(equity / prev - 1)}) since the last close and ${usd(equity - START)} (${pct(equity / START - 1)}) since the start. Completed trades: ${done} of ${TARGET_TRADES} (${cnt.open} open).`;

  const T: string[] = [subject, '', summary, ''];
  const H: string[] = [`<h2 style="margin:0 0 4px">${esc(subject)}</h2>`, `<p style="font-size:15px"><b>${esc(summary)}</b></p>`];
  const section = (title: string, lines: string[], htmlBody?: string) => { T.push(title.toUpperCase(), ...lines, ''); H.push(`<h3 style="margin:18px 0 6px">${esc(title)}</h3>`, htmlBody ?? `<ul style="margin:0;padding-left:18px">${lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>`); };
  const link = (u: string) => `<a href="${esc(u)}">${esc(u)}</a>`;

  // 2. trades last session
  const tl: string[] = [], th: string[] = [];
  for (const t of buys) { tl.push(`BOUGHT ${t.ticker} x${t.qty}${t.entry_price ? ` @ ${usd(Number(t.entry_price))}` : ' (order working)'}. Why: ${short(t.reason)} News: ${t.source_url}`); th.push(`<li><b>BOUGHT ${esc(t.ticker)}</b> x${t.qty}${t.entry_price ? ` @ ${usd(Number(t.entry_price))}` : ' (order working)'}. ${esc(short(t.reason))} News: ${link(t.source_url)}</li>`); }
  for (const t of sells) { const o = `${usd(Number(t.pnl))} (${pct(Number(t.return_pct))}${t.spy_return_pct != null ? `, SPY ${pct(Number(t.spy_return_pct))}` : ''}), exit: ${t.exit_reason}`; tl.push(`SOLD ${t.ticker} x${t.qty} @ ${usd(Number(t.exit_price))}. Result ${o}. Original news: ${t.source_url}`); th.push(`<li><b>SOLD ${esc(t.ticker)}</b> x${t.qty} @ ${usd(Number(t.exit_price))}. Result ${esc(o)}. News: ${link(t.source_url)}</li>`); }
  if (!traded) section('Trades in the last session', ['No trades were made in the last session. See "Today\'s outlook" for why.']);
  else section('Trades in the last session', tl, `<ul style="margin:0;padding-left:18px">${th.join('')}</ul>`);

  // 3. open positions
  if (!open.length) section('Open positions', ['None.']);
  else section('Open positions', open.map((t: any) => `${t.ticker} x${t.qty}${t.entry_price ? ` entered @ ${usd(Number(t.entry_price))}` : ' (order working)'}; must be sold by end of ${t.dl ?? 'its 3rd trading day'}${t.stop_price ? `; stop ${usd(Number(t.stop_price))}, target ${usd(Number(t.target_price))}` : ''}`));

  // 4. outlook
  const out: string[] = [];
  if (rules.kill_switch) out.push('The kill switch is ON: no new positions will be opened.');
  if (cands.length) for (const c of cands) out.push(`Under watch: ${c.ticker}. ${short(c.reason, 200)} (${c.source_url})`);
  else {
    out.push(`No trades planned, because nothing met the bar. In this period the system screened ${scan.items} headlines/filings, shortlisted ${scan.events} as possibly material events, and Gemini reviewed ${scan.judged}; none is currently waiting to be bought.`);
    for (const r of rej) out.push(`  - ${r.n} rejected: ${short(r.r, 160)}`);
    out.push('A quiet day is acceptable: a trade without a good reason is worse than no trade.');
  }
  if (failsafe.length) out.push(`FAIL-SAFE: ${failsafe[0].detail}`);
  if (errs.length) out.push(`Job errors in this period: ${errs.map((e) => `${e.job} x${e.n}`).join(', ')} (exits are independent of the news/Gemini step).`);
  if (pace) {
    // Neon returns jsonb already decoded (a plain string); PGlite may hand back the raw JSON text. Accept both.
    const v: unknown = pace.value;
    let note = v;
    if (typeof v === 'string') { try { note = JSON.parse(v); } catch { note = v; } }
    if (typeof note === 'string' && note) out.push(note);
  }
  section("Today's outlook", out);

  // 5. rules + emails
  const rl: string[] = [`Rules in force: version ${version} (max position ${(rules.max_position_pct * 100).toFixed(1)}%, cash buffer ${(rules.min_cash_buffer_pct * 100).toFixed(0)}%, hold ≤ ${rules.max_hold_trading_days} trading days, stop ${(rules.stop_loss_pct * 100).toFixed(0)}% / target ${(rules.take_profit_pct * 100).toFixed(0)}%, min score ${rules.min_score}).`];
  for (const r of rulech) rl.push(`Rule version ${r.version} applied ${dt(new Date(r.effective_at))}: ${r.interpretation}`);
  for (const a of applied) rl.push(`Official email "${a.subject}" → ${a.action}. ${short(a.action_detail ?? '', 300)}`);
  if (!rulech.length && !applied.length) rl.push('No rule-change emails from the official sender in this period.');
  for (const m of emails) rl.push(`Received and IGNORED: from ${m.from_addr} — "${short(m.subject ?? '', 80)}". Reason: ${short(m.action_detail ?? '', 220)}`);
  section('Rule changes applied and emails ignored', rl);

  // 6. learning
  const ll: string[] = trust.map((t: any) => `${t.source_id}: trust ${(t.alpha / (t.alpha + t.beta)).toFixed(2)} (wins ${(t.alpha).toFixed(0)}, losses ${(t.beta).toFixed(0)} incl. prior)`);
  for (const m of moves) ll.push(`Learned: ${m.note} → trust now ${Number(m.trust).toFixed(2)}`);
  if (!moves.length) ll.push('No trades closed in this period, so no source trust changed.');
  section('What the system learned', ll);

  // 7. cost
  section('Running cost (latest day)', [cost ? `${cost.day.toISOString?.().slice(0, 10) ?? cost.day}: ${cost.gemini_calls} Gemini calls, ${cost.input_tokens} in / ${cost.output_tokens} out tokens. Actual cost $0.00 (free tier). Equivalent paid-rate cost ≈ $${Number(cost.equivalent_usd).toFixed(4)}. Hosting $0.00.` : 'No Gemini usage recorded yet. Actual cost $0.00 (free tiers).']);
  // 8. link
  T.push(`DASHBOARD: ${dash}`); H.push(`<p style="margin-top:18px"><b>Dashboard:</b> ${dash.startsWith('http') ? link(dash) : esc(dash)}</p>`);
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.45;max-width:720px;color:#111">${H.join('\n')}<p style="color:#666;font-size:12px">Paper trading only. Learning exercise, not investment advice.</p></div>`;
  return { subject, text: T.join('\n') + '\nPaper trading only. Learning exercise, not investment advice.', html, emailIds: [...emails, ...applied].map((e: any) => e.id) };
}
