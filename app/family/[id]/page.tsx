import Link from 'next/link';
import { notFound } from 'next/navigation';
import { family, trades, latest, TOTAL_UNITS } from '@/lib/dashboard/data';
import { Card, Ext, Stat, Table, pct, usd, tone } from '@/components/ui';

export const dynamic = 'force-dynamic';

export default async function Family({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const n = Number(id);
  if (!Number.isInteger(n) || n < 1 || n > 14) notFound();
  const f = await family(n); const s = await latest(); const all = await trades();
  const ret = f.value / f.invested - 1;
  return (
    <div className="space-y-5">
      <Link href="/" className="text-sm text-blue-700">← Back</Link>
      <h1 className="text-2xl font-bold">{f.name} — your share of the pilot</h1>
      <div className="grid gap-3 sm:grid-cols-4">
        <Stat label="Your value today" value={usd(f.value)} />
        <Stat label="Started with" value={usd(f.invested)} />
        <Stat label="Return" value={pct(ret)} cls={tone(ret)} sub={`${usd(f.value - f.invested)}`} />
        <Stat label="Your share" value={`${(f.share * 100).toFixed(2)}%`} sub={`${f.units.toFixed(1)} units × ${usd(f.nav, 4)} per unit`} />
      </div>
      <Card title="Trades made for the whole portfolio (your share of each result shown)">
        <Table head={['Stock', 'Status', 'Why (short)', 'Your share of result']} empty="No trades yet. On quiet days the system deliberately does nothing."
          rows={all.map((t: any) => [<b key="a">{t.ticker}</b>, t.status === 'closed' ? 'Sold' : 'Held', <span key="b" className="text-slate-700">{String(t.reason).slice(0, 160)}… <Ext href={t.source_url}>news</Ext></span>, t.pnl != null ? <span key="c" className={tone(t.pnl)}>{usd(Number(t.pnl) * f.share)} ({pct(t.return_pct)})</span> : '—'])} />
      </Card>
      <Card title="How your share is calculated">
        <p className="text-sm text-slate-600">The portfolio is run as a fund with {TOTAL_UNITS.toLocaleString()} units (each unit started at $10). Your family holds {f.units.toFixed(1)} units, an equal 1/14 share. Your value is your units × the current value per unit ({usd(s.equity)} ÷ {TOTAL_UNITS.toLocaleString()}). This page shows only your family.</p>
      </Card>
    </div>
  );
}
