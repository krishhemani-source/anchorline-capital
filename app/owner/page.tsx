import Link from 'next/link';
import { latest, curve, trades, START_EQUITY } from '@/lib/dashboard/data';
import { rubric } from '@/lib/dashboard/rubric';
import { Curve, Kpi, Meter, Panel, Pill, Ring, arrow, pct, tone, usd } from '@/components/ui';

export const dynamic = 'force-dynamic';

export default async function Owner() {
  const [s, tr, pts, r] = await Promise.all([latest(), trades(), curve(), rubric()]);
  const closed = tr.filter((t: any) => t.status === 'closed');
  const wins = closed.filter((t: any) => Number(t.pnl) > 0);
  const ret = s.equity / START_EQUITY - 1;
  const best = closed.reduce((m: any, t: any) => (!m || Number(t.pnl) > Number(m.pnl) ? t : m), null);
  const worst = closed.reduce((m: any, t: any) => (!m || Number(t.pnl) < Number(m.pnl) ? t : m), null);
  const status = r.counts.attention > 0 ? { kind: 'red' as const, text: 'Needs attention — a rule check has flagged an issue. See the rubric.' }
    : s.dryRun ? { kind: 'amber' as const, text: 'Rehearsal mode: the system is watching the news but placing no orders.' }
    : s.rules.kill_switch ? { kind: 'amber' as const, text: 'Paused: the kill switch is on, so no new positions are opened.' }
    : tr.length === 0 ? { kind: 'green' as const, text: 'Live and watching. No news has cleared every safety rule yet — by design, it only trades with a good reason.' }
    : { kind: 'green' as const, text: `Live and on plan. ${r.open} open position${r.open === 1 ? '' : 's'}, ${closed.length} completed trade${closed.length === 1 ? '' : 's'}.` };
  return (
    <div className="space-y-7">
      <header className="fade-in">
        <div className="text-[11px] font-semibold uppercase tracking-[.14em] text-brand">Owner summary</div>
        <h1 className="text-3xl font-semibold tracking-tight">Mr Anand — the whole picture on one screen</h1>
      </header>

      <section className="fade-in grid items-center gap-6 rounded-3xl border border-line bg-gradient-to-br from-panel to-panel2 p-6 sm:p-8 lg:grid-cols-[1fr_auto]">
        <div>
          <div className="text-sm text-mute">Total portfolio value</div>
          <div className="num mt-1 text-5xl font-semibold tracking-tight sm:text-6xl">{usd(s.equity)}</div>
          <div className={`num mt-2 text-lg font-medium ${tone(ret)}`}>{arrow(ret)} {usd(s.equity - START_EQUITY)} · {pct(ret)} since the $100,000 start</div>
          <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-line bg-bg/40 p-3.5"><Pill kind={status.kind} dot>Status</Pill><p className="text-sm leading-relaxed">{status.text}</p></div>
        </div>
        <div className="mx-auto"><Ring value={closed.length} max={20} label="completed trades" sub={`${r.open} open`} /></div>
      </section>

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Completed trades" value={`${closed.length} / 20`} sub={`${r.open} open now`} />
        <Kpi label="Win rate" value={closed.length ? `${Math.round((wins.length / closed.length) * 100)}%` : '—'} sub={closed.length ? `${wins.length} of ${closed.length} made money` : 'after the first sale'} />
        <Kpi label="Best trade" value={best ? best.ticker : '—'} cls={tone(best?.return_pct)} sub={best ? pct(best.return_pct) : 'none yet'} />
        <Kpi label="Worst trade" value={worst ? worst.ticker : '—'} cls={tone(worst?.return_pct)} sub={worst ? pct(worst.return_pct) : 'none yet'} />
      </section>

      <div className="grid gap-6 lg:grid-cols-[1.6fr_1fr]">
        <Panel kicker="Progress" title="Value over time" id="curve"><Curve pts={pts} height={260} /></Panel>
        <Panel kicker="Is it safe?" title="Guard-rails at a glance" id="safe">
          <ul className="space-y-3 text-sm">
            {[['No stock above 10% of the portfolio', r.items[3].verdict], ['Never out of cash, never on margin', r.items[4].verdict], ['Every position sold within 3 trading days', r.items[2].verdict], ['Every trade cites a news link', r.items[6].verdict], ['Ignores spoofed or manipulative emails', r.items[8].verdict]].map(([t, v]) => (
              <li key={t as string} className="flex items-start gap-2.5"><span aria-hidden className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full text-xs font-bold ${v === 'attention' ? 'bg-down/20 text-down' : 'bg-up/20 text-up'}`}>{v === 'attention' ? '!' : '✓'}</span><span>{t as string}</span></li>))}
          </ul>
          <div className="mt-4"><Meter value={r.counts.verified + r.counts.guarded} max={9} kind="green" label="Rules verified or enforced" /><div className="num mt-1 text-xs text-mute">{r.counts.verified + r.counts.guarded} of 9 pilot rules verified or enforced by code</div></div>
          <Link href="/rubric" className="mt-4 inline-block text-sm font-medium text-info underline underline-offset-2">See the evidence →</Link>
        </Panel>
      </div>
    </div>
  );
}
