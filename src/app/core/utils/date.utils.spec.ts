import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  REPORTING_MONTH_FROM_DAY,
  fromIsoDate,
  monthBounds,
  reportingMonth,
  toIsoDate,
  toIsoMonth,
  todayIsoDate,
} from './date.utils';

describe('toIsoDate', () => {
  it('gives the local calendar date, even at local midnight', () => {
    // Local midnight is the previous day in UTC anywhere east of Greenwich,
    // which is exactly what toISOString().slice(0, 10) got wrong.
    expect(toIsoDate(new Date(2026, 10, 24, 0, 0, 0))).toBe('2026-11-24');
    expect(toIsoDate(new Date(2026, 10, 24, 23, 59, 59))).toBe('2026-11-24');
  });

  it('pads single-digit months and days', () => {
    expect(toIsoDate(new Date(2026, 0, 5))).toBe('2026-01-05');
  });
});

describe('toIsoMonth', () => {
  it('gives the local month, even in the first minutes of it', () => {
    expect(toIsoMonth(new Date(2026, 11, 1, 0, 30))).toBe('2026-12');
  });
});

describe('todayIsoDate', () => {
  afterEach(() => vi.useRealTimers());

  it('is today on the local calendar', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 24, 1, 15));

    expect(todayIsoDate()).toBe('2026-11-24');
  });
});

describe('fromIsoDate', () => {
  it('reads a date as local midnight on that day', () => {
    const date = fromIsoDate('2026-11-24');

    expect(date?.getFullYear()).toBe(2026);
    expect(date?.getMonth()).toBe(10);
    expect(date?.getDate()).toBe(24);
    expect(date?.getHours()).toBe(0);
  });

  it('round-trips with toIsoDate', () => {
    expect(toIsoDate(fromIsoDate('2026-03-29')!)).toBe('2026-03-29');
  });

  it('refuses anything that is not a date', () => {
    expect(fromIsoDate('')).toBeNull();
    expect(fromIsoDate('24/11/2026')).toBeNull();
  });
});

describe('reportingMonth', () => {
  afterEach(() => vi.useRealTimers());

  it('is the month just gone for most of a month', () => {
    expect(reportingMonth(new Date(2026, 10, 24))).toBe('2026-10');
    expect(reportingMonth(new Date(2026, 10, 1))).toBe('2026-10');
  });

  it('turns over to this month on the day the chasing starts', () => {
    // The server starts reminding instructors about this month's reports on
    // the 25th. Opening on last month from then on put every one of them one
    // change away from the page they came for.
    expect(reportingMonth(new Date(2026, 10, 25))).toBe('2026-11');
    expect(reportingMonth(new Date(2026, 10, 30))).toBe('2026-11');
  });

  it('agrees with the day the server chases from', () => {
    expect(REPORTING_MONTH_FROM_DAY).toBe(25);
  });

  it('goes back across the turn of the year', () => {
    expect(reportingMonth(new Date(2027, 0, 10))).toBe('2026-12');
  });

  it('defaults to today', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 29, 23, 40));

    expect(reportingMonth()).toBe('2026-11');
  });
});

describe('monthBounds', () => {
  it('runs from local midnight on the 1st to local midnight on the 1st of the next month', () => {
    const bounds = monthBounds('2026-11')!;

    expect(bounds.from.getTime()).toBe(new Date(2026, 10, 1).getTime());
    expect(bounds.to.getTime()).toBe(new Date(2026, 11, 1).getTime());
    expect(bounds.from.getHours()).toBe(0);
    expect(bounds.to.getDate()).toBe(1);
  });

  it('crosses into the next year from December', () => {
    expect(monthBounds('2026-12')!.to.getTime()).toBe(new Date(2027, 0, 1).getTime());
  });

  it('refuses anything that is not a month', () => {
    expect(monthBounds('2026-13')).toBeNull();
    expect(monthBounds('November')).toBeNull();
  });
});
