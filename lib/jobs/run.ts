// Every job: paper guard, DB lock (safe to run twice/concurrently), heartbeat row in run_log, errors captured.
import type { Db } from '../db/pool';
import { assertPaper } from '../alpaca/client';

export interface JobResult { job: string; status: 'ok' | 'skipped' | 'error'; detail?: string; error?: string }

export async function withJob(db: Db, job: string, fn: () => Promise<string | void>, ttlSec = 240): Promise<JobResult> {
  assertPaper();
  const got = await db.query<{ name: string }>(
    `INSERT INTO job_locks (name, locked_until) VALUES ($1, now() + ($2 || ' seconds')::interval)
     ON CONFLICT (name) DO UPDATE SET locked_until = EXCLUDED.locked_until WHERE job_locks.locked_until < now() RETURNING name`, [job, String(ttlSec)]);
  if (!got.length) return { job, status: 'skipped', detail: 'another run holds the lock' };
  const [{ id }] = await db.query<{ id: number }>("INSERT INTO run_log (job, status) VALUES ($1,'running') RETURNING id", [job]);
  try {
    const detail = (await fn()) ?? '';
    await db.query("UPDATE run_log SET status='ok', detail=$2, finished_at=now() WHERE id=$1", [id, detail]);
    return { job, status: 'ok', detail };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await db.query("UPDATE run_log SET status='error', error=$2, finished_at=now() WHERE id=$1", [id, msg.slice(0, 1000)]);
    try { (await import('./alert')).maybeAlert(db, job, msg).catch(() => {}); } catch { /* alerting must never mask the real error */ }
    return { job, status: 'error', error: msg };
  } finally {
    await db.query("UPDATE job_locks SET locked_until = now() WHERE name=$1", [job]);
  }
}

/** Auth for /api/jobs/*: Authorization: Bearer ${CRON_SECRET}, constant-time compare. */
export async function authorized(req: Request): Promise<boolean> {
  const secret = process.env.CRON_SECRET ?? '';
  if (secret.length < 16) return false;
  const given = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { timingSafeEqual } = await import('node:crypto');
  const a = Buffer.from(given), b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Scan window: weekdays, 13:00-20:59 UTC by default, so overnight/weekend news never burns Gemini calls meant for market hours. */
export function inScanWindow(now: Date, startH = Number(process.env.SCAN_START_HOUR_UTC ?? 13), endH = Number(process.env.SCAN_END_HOUR_UTC ?? 20)): boolean {
  const dow = now.getUTCDay(), h = now.getUTCHours();
  return dow >= 1 && dow <= 5 && h >= startH && h <= endH;
}
