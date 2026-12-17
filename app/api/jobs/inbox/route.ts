import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db/pool';
import { liveBroker } from '@/lib/alpaca/broker';
import { authorized, withJob } from '@/lib/jobs/run';
import { runInbox } from '@/lib/pipeline/inbox';
import { fetchGmail } from '@/lib/email/imap';
import { sendEmail } from '@/lib/email/sender';
import { tradingDays } from '@/lib/pipeline/reconcile';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

export async function GET(req: Request) {
  if (!(await authorized(req))) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const db = await getDb();
  const r = await withJob(db, 'inbox', async () => {
    const now = new Date();
    return JSON.stringify(await runInbox(db, { fetch: fetchGmail, send: sendEmail, now, tradingDays: () => tradingDays(liveBroker, now) }));
  });
  return NextResponse.json(r, { status: r.status === 'error' ? 500 : 200 });
}
export const POST = GET;
