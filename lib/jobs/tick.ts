// One scheduler tick: decides which jobs are due at this UTC moment. Called every 5 minutes by ONE cron entry.
// Each job still checks the Alpaca clock / its own window and holds its own DB lock, so extra or repeated calls are harmless.
export type JobName = 'inbox' | 'scan' | 'trade' | 'close' | 'eod' | 'report';

export function dueJobs(now: Date): JobName[] {
  const h = now.getUTCHours(), m = now.getUTCMinutes(), dow = now.getUTCDay();
  const weekday = dow >= 1 && dow <= 5;
  const due: JobName[] = [];
  if (m % 10 < 5) due.push('inbox');                                   // every 10 min, all week
  if (weekday && h >= 13 && h <= 20 && m % 20 < 5) due.push('scan');   // every 20 min in the scan window
  if (weekday && h >= 14 && h <= 20) due.push('trade');       // every 5 min, market hours
  if (weekday && h === 20) due.push('close');                 // every 5 min in the last hour
  if (weekday && h === 21 && m >= 20 && m < 25) due.push('eod');      // once, 21:20 UTC
  if ((h === 13 || h === 14) && m % 10 < 5) due.push('report');        // sends once per day after report time
  return due;
}
