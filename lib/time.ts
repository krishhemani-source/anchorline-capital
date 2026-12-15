function offsetMinutes(at: Date, tz: string): number {
  const p = new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'longOffset' }).formatToParts(at).find((x) => x.type === 'timeZoneName')?.value ?? 'GMT';
  const m = p.match(/GMT([+-])(\d{2}):?(\d{2})?/);
  return m ? (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3] ?? 0)) : 0;
}
/** "2026-12-16" + "09:30" in a timezone -> UTC Date. */
export function zonedToUtc(date: string, hhmm: string, tz = 'America/New_York'): Date {
  const [y, mo, d] = date.split('-').map(Number); const [h, m] = hhmm.split(':').map(Number);
  const guess = new Date(Date.UTC(y, mo - 1, d, h, m));
  return new Date(guess.getTime() - offsetMinutes(guess, tz) * 60_000);
}
/** Market-local (New York) calendar date of an instant, YYYY-MM-DD. */
export function etDate(at: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(at);
}
