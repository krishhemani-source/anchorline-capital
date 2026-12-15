import type { Db } from '../db/pool';
import type { Broker } from '../alpaca/broker';
import type { Sender } from '../email/sender';
import { buildReport } from '../report/build';
import { getActiveRules } from '../rules/store';

/** One report per day, enforced by the primary key on reports_sent. Safe to call every few minutes. */
export async function runReport(db: Db, b: Broker, send: Sender, now: Date): Promise<string> {
  const { rules } = await getActiveRules(db);
  const day = now.toISOString().slice(0, 10);
  const [hh, mm] = rules.report_time_utc.split(':').map(Number);
  if (now.getUTCHours() * 60 + now.getUTCMinutes() < hh * 60 + mm) return `not yet report time (${rules.report_time_utc} UTC)`;
  const cal = await b.calendar(day, day);
  if (!cal.length) return 'no US trading session today: no report';
  const claim = await db.query("INSERT INTO reports_sent (report_day, sent_at) VALUES ($1, now()) ON CONFLICT (report_day) DO NOTHING RETURNING report_day", [day]);
  if (!claim.length) return 'already sent today';
  try {
    const to = (process.env.REPORT_TO || process.env.OFFICIAL_SENDER || '').trim();
    if (!to) throw new Error('OFFICIAL_SENDER / REPORT_TO not set');
    // build BEFORE we overwrite sent_at, so "since last report" still points at the previous report
    const r = await buildReport(db, b, now);
    await send({ to, subject: r.subject, text: r.text, html: r.html });
    await db.query('UPDATE reports_sent SET sent_at=now(), subject=$2, body_text=$3 WHERE report_day=$1', [day, r.subject, r.text]);
    if (r.emailIds.length) await db.query('UPDATE emails SET reported=true WHERE id = ANY($1::int[])', [r.emailIds]);
    return `sent to ${to}`;
  } catch (e) {
    await db.query('DELETE FROM reports_sent WHERE report_day=$1', [day]); // release the claim so the next run retries
    throw e;
  }
}
