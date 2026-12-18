/**
 * Calendar dates as the school means them: the day on the wall calendar where
 * the person is, not the day in Greenwich.
 *
 * `toISOString().slice(0, 10)` reads like a date but is the UTC date. East of
 * Greenwich -- Cairo is UTC+2 or +3 -- a local midnight is the previous day in
 * UTC, so a trial offered for Tuesday was booked for Monday, and any "today"
 * worked out between midnight and two or three in the morning was yesterday.
 * Use these instead.
 */

/** Local calendar date as "YYYY-MM-DD", matching how the API sends dates. */
export function toIsoDate(date: Date): string {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-');
}

/** Local calendar month as "YYYY-MM". */
export function toIsoMonth(date: Date): string {
  return toIsoDate(date).slice(0, 7);
}

/** Today's local date as "YYYY-MM-DD". */
export function todayIsoDate(): string {
  return toIsoDate(new Date());
}

/**
 * A "YYYY-MM-DD" value -- from a date input, say -- as local midnight on that
 * day, or null if it is not one. `new Date("YYYY-MM-DD")` would read it as UTC
 * midnight instead, which is the previous evening anywhere west of Greenwich.
 */
export function fromIsoDate(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec((value ?? '').trim());
  if (!match) return null;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * A "YYYY-MM" month as the instants it starts and ends at here: local midnight
 * on the 1st, and local midnight on the 1st of the next month. A month counted
 * in UTC instead starts two or three hours late in Cairo, so a class taught on
 * the evening of the last day landed in the next month's report.
 */
export function monthBounds(month: string): { from: Date; to: Date } | null {
  const match = /^(\d{4})-(\d{2})$/.exec((month ?? '').trim());
  if (!match) return null;
  const year = Number(match[1]);
  const index = Number(match[2]) - 1;
  if (index < 0 || index > 11) return null;
  return { from: new Date(year, index, 1), to: new Date(year, index + 1, 1) };
}

/**
 * The day of the month from which this month's reports are chased.
 *
 * The same number as `MonthlyReportChase.FromDay` on the server, which starts
 * reminding instructors on this day and goes on to the end of the month.
 */
export const REPORTING_MONTH_FROM_DAY = 25;

/**
 * The month the reports page should open on, as "YYYY-MM".
 *
 * A report is written about a month that has finished, so for most of a month
 * the one worth looking at is the last one. From the 25th that stops being
 * true: the reminders have started, the deadline is the end of this month, and
 * anybody opening the page is there about the month they are still in. Opening
 * on the previous month then meant every instructor and every admin changing
 * the box before they could do anything.
 */
export function reportingMonth(today: Date = new Date()): string {
  if (today.getDate() >= REPORTING_MONTH_FROM_DAY) {
    return toIsoMonth(today);
  }

  return toIsoMonth(new Date(today.getFullYear(), today.getMonth() - 1, 1));
}

/**
 * The one locale dates are shown in, so every page reads "Dec 18" and none
 * "18 Dec". en-US, as most pages and Angular's date pipe already used.
 */
export const DISPLAY_LOCALE = 'en-US';

/** A date as it is shown on a page or a printout, in {@link DISPLAY_LOCALE}. */
export function displayDate(
  value: Date | string | number,
  options: Intl.DateTimeFormatOptions
): string {
  return new Date(value).toLocaleDateString(DISPLAY_LOCALE, options);
}
