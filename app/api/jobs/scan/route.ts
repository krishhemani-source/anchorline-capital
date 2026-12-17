import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db/pool';
import { alpaca } from '@/lib/alpaca/client';
import { authorized, withJob, inScanWindow } from '@/lib/jobs/run';
import { runScan } from '@/lib/pipeline/scan';
import { fetchAlpacaNews } from '@/lib/news/alpacaNews';
import { fetchEdgar8K } from '@/lib/news/edgar';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

export async function GET(req: Request) {
  if (!(await authorized(req))) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  if (!inScanWindow(new Date())) return NextResponse.json({ job: 'scan', status: 'skipped', detail: 'outside the scan window (weekdays 13:00-20:59 UTC)' });
  const db = await getDb();
  const r = await withJob(db, 'scan', async () => {
    const clock = await alpaca.clock();
    const s = await runScan(db, { fetchAlpaca: (since) => fetchAlpacaNews(since), fetchEdgar: fetchEdgar8K, marketOpen: clock.is_open, now: new Date() });
    return JSON.stringify(s);
  });
  return NextResponse.json(r, { status: r.status === 'error' ? 500 : 200 });
}
export const POST = GET;
