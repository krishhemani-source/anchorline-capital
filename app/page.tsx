import Link from 'next/link';
import { latest, curve, activity, START_EQUITY } from '@/lib/dashboard/data';
import { rubric } from '@/lib/dashboard/rubric';
import { Curve, Empty, Kpi, Meter, Panel, Pill, Ring, VerdictChip, ago, arrow, pct, tone, usd, when } from '@/components/ui';

export const dynamic = 'force-dynamic';

const STEPS = [
  ['1', 'Read', 'Alpaca News and SEC 8-K filings, de-duplicated into events.'],
  ['2', 'Judge', 'Gemini proposes: is this news material, which direction, how sure — with a quoted fact and link.'],
  ['3', 'Filter', 'Code scores it: confidence × materiality × source trust, and skips moves already priced in.'],
  ['4', 'Decide', 'A unit-tested risk engine has the last word: 10% cap, cash only, whole shares, rules version.'],
  ['5', 'Trade & learn', 'Bracket order on Alpaca paper, sold within 3 trading days, then source trust is updated.'],
];

export default async function Home() {
  const [s, pts, act, r] = await Promise.all([latest(), curve(), activity(8), rubric()]);
  const ret = s.equity / START_EQUITY - 1;
  const lastSpy = [...pts].reverse().find((p) => p.spy)?.spy ?? null;
  const spyRet = lastSpy ? lastSpy / START_EQUITY - 1 : null;
  const vsSpy = spyRet == null ? null : ret - spyRet;
  const cashPct = s.cash / s.equity;
  const mins = s.heartbeat ? (Date.now() - new Date(s.heartbeat).getTime()) / 60000 : null;
  return (
    <div className="space-y-8">
      {/* Hero */}
      <section className="fade-in grid items-center gap-6 rounded-3xl border border-line bg-gradient-to-br from-panel via-panel to-panel2 p-6 sm:p-8 lg:grid-cols-[1fr_auto]">
        <div>
          <Pill kind="violet" dot>Autonomous · news-driven · paper trading</Pill>
          <h1 className="mt-3 max-w-3xl text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">A trading desk that <span className="bg-gradient-to-r from-brand to-cyan-300 bg-clip-text text-transparent">explains itself</span>.</h1>
          <p className="mt-3 max-w-2xl text-[15px] leading-relaxed text-mute">Anchorline reads public news and SEC filings, trades a $100,000 Alpaca <b className="text-ink">paper</b> account, and can show its reason — with the source link — for every single decision, including the ones where it chose to do nothing. Code enforces the rules; the AI only proposes.</p>
          <div className="mt-5 flex flex-wrap gap-2.5">
            <Link href="/karthik" className="rounded-xl bg-brand px-4 py-2.5 text-sm font-semibold text-on-brand transition hover:brightness-110">Open Karthik&apos;s view</Link>
            <Link href="/rubric" className="rounded-xl border border-line bg-white/5 px-4 py-2.5 text-sm font-semibold transition hover:bg-white/10">See the rubric scorecard</Link>
          </div>
        </div>
        <div className="mx-auto"><Ring value={r.closed} max={20} label="completed trades" sub={`${r.open} open right now`} /></div>
      </section>

      {/* KPIs */}
      <section aria-label="Key figures" className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Kpi label="Portfolio value" value={usd(s.equity)} sub={<span className={tone(ret)}>{arrow(ret)} {pct(ret)} since start</span>} />
        <Kpi label="vs SPY" value={vsSpy == null ? '—' : pct(vsSpy)} cls={tone(vsSpy)} hint="Our return minus the S&P 500 ETF's return over the same period." sub={spyRet == null ? 'Needs first data points' : `SPY ${pct(spyRet)}`} />
        <Kpi label="Cash" value={usd(s.cash, 0)} sub={`${(cashPct * 100).toFixed(1)}% · buffer ≥ ${(s.rules.min_cash_buffer_pct * 100).toFixed(0)}%`} />
        <Kpi label="Open positions" value={s.open} sub={`max ${s.rules.max_open_positions} · ≤ ${(s.rules.max_position_pct * 100).toFixed(0)}% each`} />
        <Kpi label="Rule version" value={`v${s.version}`} sub={s.rules.kill_switch ? <span className="text-down">Kill switch ON</span> : 'Kill switch off'} />
        <Kpi label="Last system run" value={ago(s.heartbeat)} cls={mins != null && mins < 30 ? '' : 'text-warn'} sub={s.asOf ? `data as of ${when(s.asOf)}` : 'no data yet'} />
      </section>

      <div className="grid gap-6 lg:grid-cols-[1.7fr_1fr]">
        <Panel kicker="Performance" title="Equity curve" id="curve"><Curve pts={pts} /></Panel>
        <Panel kicker="Live feed" title="What the system just did" id="feed">
          {act.length === 0 ? <Empty title="Nothing yet" icon="◔">Decisions, trades and emails appear here the moment they happen. On quiet news days the honest answer is &ldquo;nothing cleared every rule&rdquo;.</Empty> : (
            <ol className="space-y-3">
              {act.map((a: any, i: number) => (
                <li key={i} className="rounded-xl border border-line bg-panel2/50 p-3">
                  <div className="flex items-center justify-between gap-2"><Pill kind={a.kind === 'trade' ? 'green' : a.kind === 'email' ? 'blue' : 'gray'}>{a.kind}</Pill><span className="text-[11px] text-mute">{ago(a.at)}</span></div>
                  <div className="mt-1.5 text-sm font-medium">{a.title}</div>
                  {a.detail && <p className="mt-0.5 text-xs leading-relaxed text-mute">{a.detail}</p>}
                  {a.url && <div className="mt-1 text-xs"><a className="text-info underline underline-offset-2" href={a.url} target="_blank" rel="noopener noreferrer">source ↗</a></div>}
                </li>))}
            </ol>)}
        </Panel>
      </div>

      {/* How it decides */}
      <Panel kicker="Under the hood" title="How a trade is decided" id="how">
        <ol className="grid gap-3 md:grid-cols-5">
          {STEPS.map(([n, h, d]) => (
            <li key={n} className="relative rounded-xl border border-line bg-panel2/50 p-4">
              <div className="mb-2 grid h-7 w-7 place-items-center rounded-full bg-brand/20 text-xs font-bold text-brand">{n}</div>
              <div className="font-semibold">{h}</div><p className="mt-1 text-xs leading-relaxed text-mute">{d}</p>
            </li>))}
        </ol>
        <p className="mt-3 text-xs text-mute">If Gemini is unavailable the system takes <b className="text-ink">no new entries</b> but keeps managing exits — exits never depend on the AI.</p>
      </Panel>

      {/* Rubric */}
      <Panel kicker="Graded on what it actually does" title="Rubric scorecard — live evidence" id="rubric"
        right={<Link href="/rubric" className="text-sm font-medium text-info underline underline-offset-2">Full evidence →</Link>}>
        <div className="mb-4 flex flex-wrap gap-2 text-xs">
          <Pill kind="green">✓ {r.counts.verified} verified by data</Pill><Pill kind="blue">⛨ {r.counts.guarded} enforced by code, awaiting data</Pill>
          <Pill kind="amber">◔ {r.counts.progress} in progress</Pill>{r.counts.attention > 0 && <Pill kind="red">! {r.counts.attention} need attention</Pill>}
        </div>
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {r.items.map((i) => (
            <li key={i.n} className="rounded-xl border border-line bg-panel2/50 p-4">
              <div className="flex items-start justify-between gap-2"><div className="text-sm font-semibold"><span className="mr-1.5 text-brand">{i.n}.</span>{i.title}</div></div>
              <div className="mt-2"><VerdictChip v={i.verdict} /></div>
              <div className="num mt-2 text-sm text-ink">{i.metric}</div>
              {i.n === 6 && <div className="mt-2"><Meter value={r.closed} max={20} label="Completed trades toward 20" /></div>}
            </li>))}
        </ul>
        <h3 className="mb-2 mt-6 text-sm font-semibold text-mute">What is really being tested</h3>
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          {r.pillars.map((p) => (
            <li key={p.name} className="rounded-xl border border-line bg-panel2/40 p-3.5">
              <div className="text-sm font-semibold">{p.name}</div><div className="text-[11px] text-mute">{p.question}</div>
              <div className="mt-2"><VerdictChip v={p.verdict} /></div><p className="num mt-2 text-xs text-ink">{p.metric}</p>
            </li>))}
        </ul>
      </Panel>

      {/* Audiences */}
      <section aria-label="Views" className="grid gap-4 md:grid-cols-3">
        {[['/karthik', 'Karthik · investment head', 'Layered detail: every trade with its reason, source link and rule version; every rejected candidate; source trust; rules; emails; the daily cost of running the system.', 'Overview, Ledger, Decisions, Learning, Governance, Cost, System'],
          ['/family/1', 'Client family', "One family's own share: unit-based value, return and a plain-English list of what was done and why. Nothing about other families.", '14 families · equal 1/14 units'],
          ['/owner', 'Mr Anand · owner', 'One screen: how much, how it is going, how many trades, win rate, best and worst, and a one-line status.', 'Executive summary']].map(([h, t, d, m]) => (
          <Link key={h} href={h} className="group rounded-2xl border border-line bg-panel/85 p-5 transition hover:border-brand/60 hover:bg-panel2">
            <div className="text-[11px] font-semibold uppercase tracking-[.14em] text-brand">{m}</div>
            <div className="mt-1 text-lg font-semibold">{t} <span aria-hidden className="inline-block transition group-hover:translate-x-1">→</span></div>
            <p className="mt-2 text-sm leading-relaxed text-mute">{d}</p>
          </Link>))}
      </section>
    </div>
  );
}
