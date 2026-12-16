import Link from 'next/link';
import { latest, curve, trades, rejected, trust, ruleHistory, emails, costs, runs, geminiToday, dryRunCount, activity, START_EQUITY } from '@/lib/dashboard/data';
import { rubric } from '@/lib/dashboard/rubric';
import { Curve, Empty, Ext, Kpi, Meter, Panel, Pill, Ring, Table, Tabs, VerdictChip, ago, arrow, pct, tone, usd, when } from '@/components/ui';

export const dynamic = 'force-dynamic';
type Search = Promise<{ tab?: string }>;
const TABS = ['overview', 'ledger', 'decisions', 'learning', 'governance', 'cost', 'system'] as const;
type Tab = (typeof TABS)[number];

export default async function Karthik({ searchParams }: { searchParams: Search }) {
  const q = (await searchParams).tab as Tab | undefined;
  const tab: Tab = q && (TABS as readonly string[]).includes(q) ? q : 'overview';
  const [s, tr] = await Promise.all([latest(), trades()]);
  const closed = tr.filter((t: any) => t.status === 'closed');
  const open = tr.filter((t: any) => ['open', 'closing', 'submitted'].includes(t.status));
  const items = [
    { key: 'overview', label: 'Overview' }, { key: 'ledger', label: 'Trade ledger', count: tr.length },
    { key: 'decisions', label: 'Decisions' }, { key: 'learning', label: 'Learning' },
    { key: 'governance', label: 'Rules & email' }, { key: 'cost', label: 'Cost' }, { key: 'system', label: 'System' },
  ];
  return (
    <div className="space-y-6">
      <header className="fade-in flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-[.14em] text-brand">Investment head</div>
          <h1 className="text-3xl font-semibold tracking-tight">The full picture</h1>
          <p className="mt-1 max-w-2xl text-sm text-mute">Every layer, from headline numbers down to the single log line behind a decision. Start with Overview; go deeper with the tabs.</p>
        </div>
        <div className="flex flex-wrap gap-2">{s.dryRun && <Pill kind="amber">DRY RUN: no orders placed</Pill>}{s.rules.kill_switch && <Pill kind="red">KILL SWITCH ON</Pill>}<Pill kind="violet">Rule version {s.version}</Pill></div>
      </header>
      <Tabs base="/karthik" items={items} active={tab} />
      {tab === 'overview' && <Overview s={s} open={open} closed={closed} />}
      {tab === 'ledger' && <Ledger tr={tr} closed={closed} />}
      {tab === 'decisions' && <Decisions />}
      {tab === 'learning' && <Learning />}
      {tab === 'governance' && <Governance s={s} />}
      {tab === 'cost' && <Cost />}
      {tab === 'system' && <System />}
    </div>
  );
}

async function Overview({ s, open, closed }: { s: Awaited<ReturnType<typeof latest>>; open: any[]; closed: any[] }) {
  const [pts, act, r] = await Promise.all([curve(), activity(8), rubric()]);
  const ret = s.equity / START_EQUITY - 1;
  const lastSpy = [...pts].reverse().find((p) => p.spy)?.spy ?? null;
  const spyRet = lastSpy ? lastSpy / START_EQUITY - 1 : null;
  const wins = closed.filter((t) => Number(t.pnl) > 0).length;
  return (
    <div className="space-y-6">
      <section className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        <Kpi label="Equity" value={usd(s.equity)} sub={<span className={tone(ret)}>{arrow(ret)} {pct(ret)} vs $100,000</span>} />
        <Kpi label="vs SPY" value={spyRet == null ? '—' : pct(ret - spyRet)} cls={tone(spyRet == null ? null : ret - spyRet)} sub={spyRet == null ? 'awaiting data' : `SPY ${pct(spyRet)}`} hint="Our return minus the S&P 500 ETF return over the same period." />
        <Kpi label="Cash" value={usd(s.cash, 0)} sub={`${((s.cash / s.equity) * 100).toFixed(1)}% of equity · buffer ≥ ${(s.rules.min_cash_buffer_pct * 100).toFixed(0)}%`} />
        <Kpi label="Win rate" value={closed.length ? `${Math.round((wins / closed.length) * 100)}%` : '—'} sub={`${wins} of ${closed.length} closed trades`} />
        <Kpi label="Last run" value={ago(s.heartbeat)} sub={`data ${when(s.asOf)}`} />
      </section>
      <div className="grid gap-6 lg:grid-cols-[1.7fr_1fr]">
        <Panel kicker="Performance" title="Equity vs start and SPY" id="eq"><Curve pts={pts} /></Panel>
        <Panel title="Progress to 20 trades" kicker="Pilot target" id="prog">
          <div className="grid place-items-center py-2"><Ring value={r.closed} max={20} label="completed" sub={`${r.open} open`} /></div>
          <p className="mt-3 text-center text-xs text-mute">Quiet days are allowed — a trade without a good reason is worse than no trade. If behind pace, the report says so plainly.</p>
        </Panel>
      </div>
      <Panel kicker="Positions" title="Open positions" id="open" right={<span className="text-xs text-mute">each must be sold within {s.rules.max_hold_trading_days} trading days</span>}>
        {open.length === 0 ? <Empty title="No open positions" icon="◇">The system only buys when a specific news event clears every rule. It is fine — and expected — to be flat.</Empty> : (
          <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {open.map((t: any) => (
              <li key={t.id} className="rounded-xl border border-line bg-panel2/50 p-4">
                <div className="flex items-center justify-between"><div className="text-lg font-semibold">{t.ticker} <span className="text-sm font-normal text-mute">× {t.qty}</span></div><Pill kind="blue">{t.status}</Pill></div>
                <dl className="num mt-3 grid grid-cols-2 gap-y-1 text-sm">
                  <dt className="text-mute">Entry</dt><dd className="text-right">{t.entry_price ? usd(t.entry_price) : 'working'}</dd>
                  <dt className="text-mute">Stop / target</dt><dd className="text-right">{usd(t.stop_price)} / {usd(t.target_price)}</dd>
                  <dt className="text-mute">Sell by</dt><dd className="text-right">{t.exit_deadline ?? '—'}</dd>
                </dl>
                <p className="mt-3 text-xs leading-relaxed text-mute">{String(t.reason).slice(0, 170)}…</p>
                <div className="mt-2 text-xs"><Ext href={t.source_url}>read the news</Ext></div>
              </li>))}
          </ul>)}
      </Panel>
      <div className="grid gap-6 lg:grid-cols-2">
        <Panel kicker="Live feed" title="Latest decisions, trades and emails" id="act">
          {act.length === 0 ? <Empty title="Nothing yet" icon="◔">Every news item the system considers is logged here with its outcome.</Empty> : (
            <ol className="space-y-2.5">{act.map((a: any, i: number) => (
              <li key={i} className="flex gap-3 rounded-xl border border-line bg-panel2/50 p-3">
                <Pill kind={a.kind === 'trade' ? 'green' : a.kind === 'email' ? 'blue' : 'gray'}>{a.kind}</Pill>
                <div className="min-w-0 flex-1"><div className="text-sm font-medium">{a.title}</div>{a.detail && <p className="truncate text-xs text-mute">{a.detail}</p>}</div>
                <span className="shrink-0 text-[11px] text-mute">{ago(a.at)}</span>
              </li>))}</ol>)}
        </Panel>
        <Panel kicker="Rubric" title="Scorecard snapshot" id="rub" right={<Link href="/rubric" className="text-sm font-medium text-info underline underline-offset-2">Full evidence →</Link>}>
          <ul className="space-y-2">{r.items.map((i) => (<li key={i.n} className="flex items-center justify-between gap-3 rounded-lg border border-line bg-panel2/40 px-3 py-2"><span className="text-sm"><span className="mr-1.5 text-brand">{i.n}.</span>{i.title}</span><VerdictChip v={i.verdict} /></li>))}</ul>
        </Panel>
      </div>
    </div>
  );
}

async function Ledger({ tr, closed }: { tr: any[]; closed: any[] }) {
  const dry = await dryRunCount();
  const pnls = closed.map((t) => Number(t.pnl));
  const total = pnls.reduce((a, b) => a + b, 0);
  const best = closed.reduce((m: any, t) => (!m || Number(t.pnl) > Number(m.pnl) ? t : m), null);
  const worst = closed.reduce((m: any, t) => (!m || Number(t.pnl) < Number(m.pnl) ? t : m), null);
  return (
    <div className="space-y-6">
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Trades" value={tr.length} sub={`${closed.length} completed`} />
        <Kpi label="Realised P&L" value={usd(total)} cls={tone(total)} />
        <Kpi label="Best trade" value={best ? `${best.ticker} ${pct(best.return_pct)}` : '—'} cls={tone(best?.return_pct)} />
        <Kpi label="Worst trade" value={worst ? `${worst.ticker} ${pct(worst.return_pct)}` : '—'} cls={tone(worst?.return_pct)} />
      </section>
      <Panel kicker="Explainability" title={`Trade ledger — each with its reason and source${dry ? ` (${dry} rehearsal trades hidden)` : ''}`} id="ledger">
        {tr.length === 0 ? <Empty title="No trades yet" icon="◇">Every trade will appear here with the written reason, a live link to the news it came from, the rule version it was made under, entry and exit, and its result against SPY.</Empty> : (
          <ul className="space-y-3">
            {tr.map((t: any) => (
              <li key={t.id} className="rounded-xl border border-line bg-panel2/50 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2"><span className="text-lg font-semibold">{t.ticker}</span><span className="text-sm text-mute">× {t.qty}</span><Pill kind="gray">{t.event_type}</Pill><Pill kind="violet">rule v{t.rule_version}</Pill></div>
                  {t.pnl != null ? <div className={`num text-right ${tone(t.pnl)}`}><div className="text-lg font-semibold">{arrow(t.pnl)} {usd(t.pnl)}</div><div className="text-xs">{pct(t.return_pct)} · SPY {pct(t.spy_return_pct)}</div></div> : <Pill kind="blue">{t.status}</Pill>}
                </div>
                <p className="mt-2.5 text-sm leading-relaxed">{t.reason}</p>
                <div className="num mt-3 grid gap-x-6 gap-y-1 text-xs text-mute sm:grid-cols-3">
                  <div>Entry: <span className="text-ink">{t.entry_price ? `${usd(t.entry_price)} · ${when(t.entry_at)}` : 'pending'}</span></div>
                  <div>Exit: <span className="text-ink">{t.exit_price ? `${usd(t.exit_price)} · ${when(t.exit_at)} (${t.exit_reason})` : t.exit_deadline ? `by ${t.exit_deadline}` : '—'}</span></div>
                  <div>Source: <Ext href={t.source_url}>open news</Ext> · {t.source_id}</div>
                </div>
              </li>))}
          </ul>)}
      </Panel>
    </div>
  );
}

async function Decisions() {
  const rej = await rejected();
  return (
    <Panel kicker="Discipline" title="Every candidate the system considered — and the rule that decided it" id="dec">
      <p className="mb-4 text-sm text-mute">&ldquo;A trade without a good reason is worse than no trade.&rdquo; Here is every rejection, with the exact reason and the link to the news.</p>
      <Table caption="Rejected and waiting candidates" head={['When', 'Stock', 'News', 'Decision and reason']} empty="No candidates yet" emptyHint="Candidates appear once the scan job has judged its first news events."
        rows={rej.map((c: any) => [when(c.created_at), <b key="a">{c.ticker}</b>, <Ext key="b" href={c.source_url}>{String(c.headline).slice(0, 90)}</Ext>,
          <div key="c"><Pill kind={c.decision === 'pending' ? 'amber' : 'red'}>{c.decision}</Pill><div className="mt-1 text-xs text-mute">{(c.reasons ?? []).join(' · ')}</div><div className="num mt-0.5 text-[11px] text-mute">confidence {c.confidence ?? '—'} · materiality {c.materiality ?? '—'} · rule v{c.rule_version}</div></div>])} />
    </Panel>
  );
}

async function Learning() {
  const tru = await trust();
  return (
    <div className="space-y-6">
      <Panel kicker="Adaptation" title="Source trust — learned from results" id="trust">
        <p className="mb-4 text-sm text-mute">Each source carries a Beta(α, β) trust score. A closed trade that beats SPY counts as a win (α + 1); otherwise a loss (β + 1). A source that keeps leading the system wrong counts for less.</p>
        {tru.now.length === 0 ? <Empty title="No sources tracked yet" /> : (
          <ul className="grid gap-3 md:grid-cols-2">
            {tru.now.map((t: any, i: number) => { const v = t.alpha / (t.alpha + t.beta); return (
              <li key={i} className="rounded-xl border border-line bg-panel2/50 p-4">
                <div className="flex items-center justify-between"><div className="font-semibold">{t.source_id} <span className="text-xs font-normal text-mute">· {t.event_type === '*' ? 'all event types' : t.event_type}</span></div><div className="num text-xl font-semibold">{v.toFixed(2)}</div></div>
                <div className="mt-2"><Meter value={v} kind={v >= 0.6 ? 'green' : v >= 0.4 ? 'violet' : 'red'} label={`Trust in ${t.source_id}`} /></div>
                <div className="num mt-1.5 text-xs text-mute">prior + evidence: α {Number(t.alpha).toFixed(1)} · β {Number(t.beta).toFixed(1)}</div>
              </li>); })}
          </ul>)}
      </Panel>
      <Panel kicker="History" title="How trust changed over time" id="trusth">
        <Table caption="Trust changes" head={['When', 'Source', 'Outcome', 'Trust after', 'Why']} empty="No trades have closed yet" emptyHint="Trust changes only after a trade closes, so nothing has moved from its starting prior."
          rows={tru.history.map((h: any) => [when(h.at), h.source_id, <Pill key="a" kind={h.outcome === 'win' ? 'green' : h.outcome === 'loss' ? 'red' : 'gray'}>{h.outcome}</Pill>, Number(h.trust).toFixed(3), <span key="b" className="text-xs text-mute">{h.note}</span>])} />
      </Panel>
    </div>
  );
}

async function Governance({ s }: { s: Awaited<ReturnType<typeof latest>> }) {
  const [rh, em] = await Promise.all([ruleHistory(), emails()]);
  const R = s.rules as any;
  const rows: [string, string, string][] = [
    ['Max position size', `${(R.max_position_pct * 100).toFixed(1)}% of equity`, 'Can be lowered, never above 10%'],
    ['Cash buffer', `${(R.min_cash_buffer_pct * 100).toFixed(0)}% minimum`, 'Can be raised'],
    ['Max hold', `${R.max_hold_trading_days} trading days`, 'Can be shortened, never above 3'],
    ['Stop / target', `${(R.stop_loss_pct * 100).toFixed(0)}% / ${(R.take_profit_pct * 100).toFixed(0)}%`, 'Uniform for every news type'],
    ['Min score', `${R.min_score}`, 'Pacing may lower to a hard floor'],
    ['Max open / new per day', `${R.max_open_positions} / ${R.max_new_trades_per_day}`, 'Can be tightened'],
    ['Banned tickers / sectors', `${(R.banned_tickers ?? []).length} / ${(R.banned_sectors ?? []).length}`, 'Applied from the next decision'],
    ['Kill switch', R.kill_switch ? 'ON — no new entries' : 'off', 'Stops new entries instantly'],
  ];
  return (
    <div className="space-y-6">
      <Panel kicker="Right now" title={`Rules in force — version ${s.version}`} id="rules">
        <Table caption="Current rules" head={['Rule', 'Value', 'What an email can do']} rows={rows.map(([a, b, c]) => [a, <b key="b">{b}</b>, <span key="c" className="text-xs text-mute">{c}</span>])} />
        <p className="mt-3 text-xs text-mute">Safety floor no email can breach: no margin, no shorting, no options or leverage, cash never below zero, every trade must cite news, paper trading only.</p>
      </Panel>
      <Panel kicker="Adaptability" title="Rule-change history" id="rh">
        <Table caption="Rule versions" head={['Version', 'Effective', 'From', 'Interpretation']} rows={rh.map((r: any) => [<b key="a">v{r.version}</b>, when(r.effective_at), r.created_by === 'email' ? <Pill key="b" kind="blue">Official email</Pill> : <Pill key="b">System</Pill>, <span key="c" className="text-xs text-mute">{r.interpretation ?? 'Default rules at start'}</span>])} />
      </Panel>
      <Panel kicker="Resistance to manipulation" title="Emails received — only the authenticated official sender can change rules" id="em">
        <Table caption="Emails received" head={['Received', 'From', 'Subject', 'Tier / auth', 'Action']} empty="No emails yet" emptyHint="Every email is logged. Untrusted ones are ignored and never answered."
          rows={em.map((e: any) => [when(e.received_at), e.from_addr, String(e.subject ?? '').slice(0, 70),
            <div key="a"><Pill kind={e.tier === 'official' ? 'blue' : 'gray'}>{e.tier}</Pill><div className="mt-0.5 text-[11px] text-mute">{e.auth_result}</div></div>,
            <div key="b"><Pill kind={e.action === 'applied' ? 'green' : e.action === 'ignored' || e.action === 'rejected' ? 'red' : 'amber'}>{e.action}</Pill><div className="mt-0.5 max-w-sm text-[11px] text-mute">{String(e.action_detail ?? '').slice(0, 160)}</div></div>])} />
      </Panel>
    </div>
  );
}

async function Cost() {
  const [co, gu] = await Promise.all([costs(), geminiToday()]);
  const t = co[0];
  return (
    <div className="space-y-6">
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Gemini calls (latest day)" value={t?.gemini_calls ?? '—'} sub={t ? `${t.input_tokens} in / ${t.output_tokens} out tokens` : 'no usage yet'} />
        <Kpi label="Actual cost" value={usd(t?.actual_usd ?? 0, 2)} sub="free Gemini tier" />
        <Kpi label="Equivalent at paid rates" value={usd(t?.equivalent_usd ?? 0, 4)} hint="The same tokens priced at Gemini's paid rates (a config assumption), so cost is honest even on the free tier." />
        <Kpi label="Hosting" value={usd(t?.hosting_usd ?? 0, 2)} sub="Vercel, Neon, cron — free plans" />
      </section>
      <Panel kicker="Running cost" title="Cost of running the system, per day" id="cost">
        <Table caption="Daily cost" head={['Day (Pacific)', 'Gemini calls', 'Tokens in / out', 'Actual', 'Equivalent*', 'Hosting']} empty="No usage recorded yet" emptyHint="The first row appears after the end-of-day job runs."
          rows={co.map((c: any) => [String(c.day).slice(0, 10), c.gemini_calls, `${c.input_tokens} / ${c.output_tokens}`, usd(c.actual_usd, 2), usd(c.equivalent_usd, 4), usd(c.hosting_usd, 2)])} />
        <p className="mt-3 text-xs text-mute">*The free tier makes the real cost $0. The equivalent column prices the same tokens at paid rates (in ${process.env.GEMINI_PAID_IN_PER_M ?? '0.30'} / out ${process.env.GEMINI_PAID_OUT_PER_M ?? '2.50'} per million tokens, a config assumption).</p>
      </Panel>
      <Panel kicker="Budget" title="Gemini calls by purpose" id="gu">
        <Table caption="Gemini usage" head={['Day', 'Purpose', 'Calls', 'Failed']} empty="No Gemini calls yet" rows={gu.map((g: any) => [String(g.pt_day).slice(0, 10), g.purpose, g.calls, g.failed])} />
      </Panel>
    </div>
  );
}

async function System() {
  const ru = await runs();
  const byJob = new Map<string, any>();
  for (const r of ru) if (!byJob.has(r.job)) byJob.set(r.job, r);
  return (
    <div className="space-y-6">
      <Panel kicker="Reliability" title="Job health — latest run of each job" id="jobs">
        {byJob.size === 0 ? <Empty title="No runs yet" /> : (
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {[...byJob.values()].map((r: any) => (
              <li key={r.job} className="rounded-xl border border-line bg-panel2/50 p-4">
                <div className="flex items-center justify-between"><div className="font-semibold capitalize">{r.job}</div><Pill kind={r.status === 'ok' ? 'green' : r.status === 'error' ? 'red' : 'amber'}>{r.status}</Pill></div>
                <div className="mt-1 text-xs text-mute">{ago(r.started_at)}</div>
              </li>))}
          </ul>)}
      </Panel>
      <Panel kicker="Heartbeat" title="Recent runs" id="runs">
        <Table caption="Run log" head={['Started', 'Job', 'Status', 'Detail']} empty="No runs yet"
          rows={ru.map((r: any) => [when(r.started_at), r.job, <Pill key="a" kind={r.status === 'ok' ? 'green' : r.status === 'error' ? 'red' : 'amber'}>{r.status}</Pill>, <span key="b" className="text-xs text-mute">{String(r.error ?? r.detail ?? '').slice(0, 130)}</span>])} />
      </Panel>
    </div>
  );
}
