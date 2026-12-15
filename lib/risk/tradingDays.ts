// Trading-day maths on a list of market dates (YYYY-MM-DD) taken from Alpaca's /v2/calendar.
// Convention (DECISIONS.md): the entry day counts as day 1. With max_hold=3 the position must be
// closed by the end of the 3rd trading day, e.g. enter Thu -> must be flat by Mon's close.
export function exitDeadline(entryDate: string, maxHoldDays: number, tradingDays: string[]): string {
  const days = [...tradingDays].sort();
  const i = days.indexOf(entryDate);
  if (i < 0) throw new Error(`entry date ${entryDate} is not a trading day in the calendar`);
  const j = i + maxHoldDays - 1;
  if (j >= days.length) throw new Error('calendar does not extend far enough to compute the deadline');
  return days[j];
}

/** True if today is on/after the deadline, i.e. the position must be closed today. */
export function isExitDue(today: string, deadline: string): boolean {
  return today >= deadline;
}
