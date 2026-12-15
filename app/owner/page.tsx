import Link from 'next/link';
import { latest, trades, START_EQUITY } from '@/lib/dashboard/data';
import { Card, Stat, pct, usd, tone } from '@/components/ui';

export const dynamic = 'force-dynamic';

export default async function Owner() {
  const s = await latest(); const all = await trades();
  const closed = all.filter((t: any) => t.status === 'closed' && t.return_pct != null);
  const best = closed.reduce((a: any, t: any) => (!a || Number(t.pnl) > Number(a.pnl) ? t : a), null);
  const worst = closed.reduce((a: any, t: any) => (!a || Number(t.pnl) < Number(a.pnl) ? t : a), null);
  const ret = s.equity / START_EQUITY - 1;
  const status = s.rules.kill_switch ? 'Trading is paused (kill switch on).' : s.dryRun ? 'Running in rehearsal mode: no orders are being placed.' : ret >= 0 ? 'On track: the portfolio is above its starting value.' : 'The portfolio is below its starting value; the rules are limiting how much any one idea can lose.';
  return (
    <div className="space-y-5">
      <Link href="/" className="text-sm text-blue-700">← Back</Link>
      <h1 className="text-2xl font-bold">Portfolio summary</h1>
      <p className="rounded-lg bg-blue-50 p-3 text-blue-900">{status}</p>
      <div className="grid gap-3 sm:grid-cols-4">
        <Stat label="Total value" value={usd(s.equity)} />
        <Stat label="Return since start" value={pct(ret)} cls={tone(ret)} sub={`${usd(s.equity - START_EQUITY)} on ${usd(START_EQUITY, 0)}`} />
        <Stat label="Completed trades" value={`${s.done} of 20`} sub={`${s.open} open now`} />
        <Stat label="Win rate" value={closed.length ? `${Math.round((s.wins / closed.length) * 100)}%` : '—'} sub={`${s.wins} of ${closed.length} closed`} />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Card title="Best trade">{best ? <p>{best.ticker}: <b className={tone(best.pnl)}>{usd(best.pnl)}</b> ({pct(best.return_pct)})</p> : <p className="text-slate-500">No closed trades yet.</p>}</Card>
        <Card title="Worst trade">{worst ? <p>{worst.ticker}: <b className={tone(worst.pnl)}>{usd(worst.pnl)}</b> ({pct(worst.return_pct)})</p> : <p className="text-slate-500">No closed trades yet.</p>}</Card>
      </div>
      <p className="text-xs text-slate-500">Mr Anand views results only. Pilot rules are set by the investment head and cannot be changed from this page.</p>
    </div>
  );
}
