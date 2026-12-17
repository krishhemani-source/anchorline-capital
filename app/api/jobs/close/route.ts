import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db/pool';
import { liveBroker } from '@/lib/alpaca/broker';
import { authorized, withJob } from '@/lib/jobs/run';
import { reconcile } from '@/lib/pipeline/reconcile';
import { runExits } from '@/lib/pipeline/exits';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

// Exits only (and the last-day flatten). Runs from ~20:30 UTC, safe to run repeatedly.
export async function GET(req: Request) {
  if (!(await authorized(req))) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const db = await getDb();
  const r = await withJob(db, 'close', async () => {
    const now = new Date();
    const ex = await runExits(db, liveBroker, now);
    const rec = await reconcile(db, liveBroker, now);
    return JSON.stringify({ ex, rec });
  });
  return NextResponse.json(r, { status: r.status === 'error' ? 500 : 200 });
}
export const POST = GET;
