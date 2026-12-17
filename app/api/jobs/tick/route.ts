import { NextResponse, after } from 'next/server';
import { authorized } from '@/lib/jobs/run';
import { dueJobs, type JobName } from '@/lib/jobs/tick';
import { GET as inbox } from '../inbox/route';
import { GET as scan } from '../scan/route';
import { GET as trade } from '../trade/route';
import { GET as close } from '../close/route';
import { GET as eod } from '../eod/route';
import { GET as report } from '../report/route';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;
const handlers: Record<JobName, (r: Request) => Promise<Response>> = { inbox, scan, trade, close, eod, report };

export async function GET(req: Request) {
  if (!(await authorized(req))) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const url = new URL(req.url);
  const only = url.searchParams.get('only') as JobName | null;           // manual override, e.g. ?only=trade
  const names = only && handlers[only] ? [only] : dueJobs(new Date());
  // Respond immediately (cron-job.org's free plan cuts requests off at 30 s) and run the due jobs after the response.
  // Each job writes its own heartbeat row, so results are visible on the dashboard's System tab.
  if (url.searchParams.get('wait') === '1') {
    const settled = await Promise.allSettled(names.map(async (n) => ({ n, body: await (await handlers[n](req)).json() })));
    const results = settled.map((s, i) => s.status === 'fulfilled' ? { job: names[i], status: s.value.body.status ?? 'ok' } : { job: names[i], status: 'error', error: String(s.reason).slice(0, 120) });
    return NextResponse.json({ tick: new Date().toISOString(), ran: results });
  }
  after(async () => { await Promise.allSettled(names.map((n) => handlers[n](req))); });
  return NextResponse.json({ tick: new Date().toISOString(), accepted: names });
}
export const POST = GET;
