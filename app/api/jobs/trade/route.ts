import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db/pool';
import { liveBroker } from '@/lib/alpaca/broker';
import { authorized, withJob } from '@/lib/jobs/run';
import { reconcile } from '@/lib/pipeline/reconcile';
import { runExits } from '@/lib/pipeline/exits';
import { runEntries } from '@/lib/pipeline/entries';
import { recordTick } from '@/lib/pipeline/eod';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

// Order matters: reconcile (truth) -> exits (never depend on Gemini) -> entries (can fail safely).
export async function GET(req: Request) {
  if (!(await authorized(req))) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const db = await getDb();
  const r = await withJob(db, 'trade', async () => {
    const now = new Date();
    const rec = await reconcile(db, liveBroker, now);
    const ex = await runExits(db, liveBroker, now);
    let en: unknown = { skipped: 'exit errors present: no new entries this run' };
    if (!ex.errors.length) en = await runEntries(db, liveBroker, now);
    await recordTick(db, liveBroker).catch(() => {});
    return JSON.stringify({ rec, ex, en });
  });
  return NextResponse.json(r, { status: r.status === 'error' ? 500 : 200 });
}
export const POST = GET;
