import Link from 'next/link';
import { latest } from '@/lib/dashboard/data';
import { Badge, Stat, ago, pct, usd, tone } from '@/components/ui';

export const dynamic = 'force-dynamic';

export default async function Home() {
  const s = await latest().catch(() => null);
  const mins = s?.heartbeat ? (Date.now() - new Date(s.heartbeat).getTime()) / 60000 : null;
  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold sm:text-3xl">Anchorline Capital — News-Driven Pilot</h1>
        <p className="mt-1 text-slate-600">An autonomous system that reads public news and SEC filings and trades a $100,000 Alpaca <b>paper</b> account under strict, versioned rules.</p>
      </header>
      {s ? (
        <div className="grid gap-3 sm:grid-cols-4">
          <Stat label="Portfolio value" value={usd(s.equity)} sub={<span className={tone(s.equity - 100000)}>{pct(s.equity / 100000 - 1)} since start</span>} />
          <Stat label="Completed trades" value={`${s.done} / 20`} sub={`${s.open} open`} />
          <Stat label="System heartbeat" value={ago(s.heartbeat)} sub={mins != null && mins > 30 ? <Badge kind="amber">no run for over 30 min</Badge> : <Badge kind="green">running</Badge>} />
          <Stat label="Mode" value={s.dryRun ? 'Dry run' : 'Live paper'} sub={s.rules.kill_switch ? <Badge kind="red">kill switch ON</Badge> : `Rule version ${s.version}`} />
        </div>
      ) : <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">The system has not recorded data yet.</p>}
      <div className="grid gap-4 sm:grid-cols-3">
        {[['/karthik', 'Karthik — investment head', 'Every trade, its reason and news source, rule versions, emails, source trust, and the daily cost of running the system.'],
          ['/family/1', 'Family view', "A representative family's own share of the portfolio: value, return, and a simple list of trades."],
          ['/owner', 'Mr Anand — owner summary', 'One screen: total value, return, completed trades, win rate, best and worst trade.']].map(([h, t, d]) => (
          <Link key={h} href={h} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-blue-400 hover:shadow">
            <div className="font-semibold text-blue-800">{t} →</div><p className="mt-2 text-sm text-slate-600">{d}</p>
          </Link>))}
      </div>
    </div>
  );
}
