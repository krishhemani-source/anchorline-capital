import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db/pool';
import { liveBroker } from '@/lib/alpaca/broker';
import { authorized, withJob } from '@/lib/jobs/run';
import { runEod } from '@/lib/pipeline/eod';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

export async function GET(req: Request) {
  if (!(await authorized(req))) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const db = await getDb();
  const r = await withJob(db, 'eod', async () => JSON.stringify(await runEod(db, liveBroker, new Date())));
  return NextResponse.json(r, { status: r.status === 'error' ? 500 : 200 });
}
export const POST = GET;
