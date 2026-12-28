/**
 * The same clock time on the same weekday for a number of weeks, starting with `first`.
 * Counted in calendar days, so the clock time stays the same when daylight saving changes.
 */
export function weeklyTimes(first: Date, weeks: number): Date[] {
  return Array.from({ length: weeks }, (_, i) => {
    const d = new Date(first);
    d.setDate(d.getDate() + i * 7);
    return d;
  });
}
