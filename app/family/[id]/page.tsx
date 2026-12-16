import Link from 'next/link';
import { notFound } from 'next/navigation';
import { family, trades, latest, curve, TOTAL_UNITS, START_EQUITY } from '@/lib/dashboard/data';
import { Curve, Empty, Ext, Kpi, Panel, Pill, arrow, pct, tone, usd, when } from '@/components/ui';

export const dynamic = 'force-dynamic';

export default async function Family({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const n = Number(id);
  if (!Number.isInteger(n) || n < 1 || n > 14) notFound();
  const [f, s, all, pts] = await Promise.all([family(n), latest(), trades(), curve()]);
  const ret = f.value / f.invested - 1;
  const mine = pts.map((p) => ({ t: p.t, v: (p.v / START_EQUITY) * f.invested, spy: p.spy ? (p.spy / START_EQUITY) * f.invested : null }));
  return (
    <div className="space-y-7">
      <header className="fade-in space-y-3">
        <div className="text-[11px] font-semibold uppercase tracking-[.14em] text-brand">Client family view</div>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h1 className="text-3xl font-semibold tracking-tight">{f.name} — your share of the pilot</h1>
          {s.dryRun && <Pill kind="amber">Rehearsal: no orders placed yet</Pill>}
        </div>
        <nav aria-label="Choose a family" className="-mx-1 overflow-x-auto"><ul className="flex min-w-max gap-1">{Array.from({ length: 14 }, (_, i) => i + 1).map((k) => (
          <li key={k}><Link href={`/family/${k}`} aria-current={k === n ? 'page' : undefined} className={`block rounded-lg px-3 py-1.5 text-sm ${k === n ? 'bg-brand/25 font-semibold ring-1 ring-brand/50' : 'text-mute hover:bg-white/5'}`}>{k}</Link></li>))}</ul></nav>
        <p className="text-xs text-mute">Showing one representative family at a time. Every family holds an equal 1/14 share, so each sees the same percentage result.</p>
      </header>

      <section className="fade-in rounded-3xl border border-line bg-gradient-to-br from-panel to-panel2 p-6 sm:p-8">
        <div className="text-sm text-mute">Your share is worth</div>
        <div className="num mt-1 text-5xl font-semibold tracking-tight sm:text-6xl">{usd(f.value)}</div>
        <div className={`num mt-2 text-lg font-medium ${tone(ret)}`}>{arrow(ret)} {usd(f.value - f.invested)} · {pct(ret)} since the start</div>
      </section>

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Started with" value={usd(f.invested)} />
        <Kpi label="Your share" value={`${(f.share * 100).toFixed(2)}%`} sub="of the whole portfolio" />
        <Kpi label="Units held" value={f.units.toFixed(1)} sub={`of ${TOTAL_UNITS.toLocaleString()} total`} />
        <Kpi label="Value per unit" value={usd(f.nav, 4)} sub={`started at ${usd(f.nav0, 2)}`} hint="Each unit started at $10. The unit price moves with the portfolio." />
      </section>

      <Panel kicker="Your journey" title="Your share over time" id="curve"><Curve pts={mine} height={260} /></Panel>

      <Panel kicker="Plain English" title="What was done on your behalf" id="trades" right={<span className="text-xs text-mute">whole portfolio · your share of each result</span>}>
        {all.length === 0 ? <Empty title="No trades yet" icon="◇">On quiet days the system deliberately does nothing — it only buys when a specific news event passes every safety rule. When it does trade, each trade appears here with a plain reason and a link to the news.</Empty> : (
          <ul className="space-y-3">{all.map((t: any) => (
            <li key={t.id} className="rounded-xl border border-line bg-panel2/50 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2"><span className="text-lg font-semibold">{t.ticker}</span><Pill kind={t.status === 'closed' ? 'gray' : 'blue'}>{t.status === 'closed' ? 'Sold' : 'Held'}</Pill></div>
                {t.pnl != null ? <span className={`num font-semibold ${tone(t.pnl)}`}>{arrow(t.pnl)} {usd(Number(t.pnl) * f.share)}</span> : <span className="text-xs text-mute">in progress</span>}
              </div>
              <p className="mt-2 text-sm leading-relaxed text-mute">{String(t.reason).slice(0, 220)}{String(t.reason).length > 220 ? '…' : ''}</p>
              <div className="mt-2 flex flex-wrap gap-x-4 text-xs text-mute"><span>{t.entry_at ? when(t.entry_at) : 'pending'}</span><Ext href={t.source_url}>read the news</Ext></div>
            </li>))}</ul>)}
      </Panel>

      <Panel kicker="Transparency" title="How your share is calculated" id="how">
        <p className="max-w-3xl text-sm leading-relaxed text-mute">The portfolio runs like a small fund with {TOTAL_UNITS.toLocaleString()} units, each worth $10 at the start. Your family holds {f.units.toFixed(1)} units — an equal 1/14 share (an assumption we record rather than guess at). Your value is simply <b className="text-ink">your units × the current unit price</b>; the unit price is the portfolio&apos;s total value divided by all units. You see nothing about other families.</p>
      </Panel>
    </div>
  );
}
