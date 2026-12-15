import type { Db } from '../db/pool';
// Failure alert to Krish's address ONLY (never squad_1) if a job fails 3 times in a row. Max one per job per 3 hours.
export async function maybeAlert(db: Db, job: string, error: string) {
  const to = process.env.ALERT_EMAIL?.trim();
  if (!to) return;
  const last = await db.query<{ status: string }>('SELECT status FROM run_log WHERE job=$1 ORDER BY id DESC LIMIT 3', [job]);
  if (last.length < 3 || !last.every((r) => r.status === 'error')) return;
  const [k] = await db.query<{ value: string }>('SELECT value FROM kv WHERE key=$1', ['alert:' + job]);
  if (k && Date.now() - new Date(k.value).getTime() < 3 * 3600_000) return;
  await db.query('INSERT INTO kv (key,value) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value=$2, updated_at=now()', ['alert:' + job, JSON.stringify(new Date().toISOString())]);
  const { sendEmail } = await import('../email/sender');
  await sendEmail({ to, subject: `[Anchorline ALERT] job "${job}" failed 3 times in a row`, text: `Job ${job} has failed 3 runs in a row.\nLatest error: ${error}\n\nExits still run in the trade/close jobs; check the dashboard run log.` });
}
