import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  addDays,
  daysBetween,
  isSameDay,
  lastNDays,
  minutesToHm,
  parseISO,
  prettyDate,
  secToPace,
  toISODate,
  todayISO,
  weekdayShort,
} from './date';

// The suite runs in Europe/London (see the `test` npm script). UK clocks change
// at 01:00, so local midnight *on* the transition day is still the old offset —
// the short/long day is the transition day itself, measured midnight to
// midnight. In 2026: 29 March runs 23h, 25 October runs 25h.
const SHORT_DAY = '2026-03-29';
const LONG_DAY = '2026-10-25';

afterEach(() => {
  vi.useRealTimers();
});

describe('toISODate', () => {
  it('formats a date as YYYY-MM-DD in local time', () => {
    expect(toISODate(new Date(2026, 5, 20))).toBe('2026-06-20');
  });

  it('zero-pads single-digit months and days', () => {
    expect(toISODate(new Date(2026, 0, 5))).toBe('2026-01-05');
  });

  it('uses the local day, not the UTC day', () => {
    // 23:30 local on 20 June is already 22:30 UTC — still the 20th locally.
    expect(toISODate(new Date(2026, 5, 20, 23, 30))).toBe('2026-06-20');
  });

  it('defaults to now', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 5, 20, 12));
    expect(toISODate()).toBe('2026-06-20');
  });
});

describe('todayISO', () => {
  it('returns the current local day', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 31, 23, 59));
    expect(todayISO()).toBe('2026-12-31');
  });
});

describe('parseISO', () => {
  it('round-trips with toISODate', () => {
    expect(toISODate(parseISO('2026-06-20'))).toBe('2026-06-20');
  });

  it('parses to local midnight', () => {
    const d = parseISO('2026-06-20');
    expect(d.getFullYear()).toBe(2026);
    expect(d.getMonth()).toBe(5);
    expect(d.getDate()).toBe(20);
    expect(d.getHours()).toBe(0);
  });
});

describe('addDays', () => {
  it('adds within a month', () => {
    expect(addDays('2026-06-20', 3)).toBe('2026-06-23');
  });

  it('subtracts with a negative count', () => {
    expect(addDays('2026-06-20', -3)).toBe('2026-06-17');
  });

  it('returns the same day for zero', () => {
    expect(addDays('2026-06-20', 0)).toBe('2026-06-20');
  });

  it('crosses a month boundary', () => {
    expect(addDays('2026-01-31', 1)).toBe('2026-02-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });

  it('crosses a year boundary', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2027-01-01', -1)).toBe('2026-12-31');
  });

  it('handles leap and non-leap Februaries', () => {
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2028-02-29', 1)).toBe('2028-03-01');
    expect(addDays('2026-02-28', 1)).toBe('2026-03-01');
  });

  it('crosses DST boundaries without skipping or repeating a day', () => {
    // Stepping off a 23h day and off a 25h day must each advance exactly one.
    expect(addDays(SHORT_DAY, 1)).toBe('2026-03-30');
    expect(addDays('2026-03-30', -1)).toBe(SHORT_DAY);
    expect(addDays(LONG_DAY, 1)).toBe('2026-10-26');
    expect(addDays('2026-10-26', -1)).toBe(LONG_DAY);
  });

  it('spans a multi-month range consistently', () => {
    expect(addDays('2026-01-01', 365)).toBe('2027-01-01');
  });
});

describe('daysBetween', () => {
  it('counts forward days as positive', () => {
    expect(daysBetween('2026-06-20', '2026-06-23')).toBe(3);
  });

  it('counts backward days as negative', () => {
    expect(daysBetween('2026-06-23', '2026-06-20')).toBe(-3);
  });

  it('returns zero for the same day', () => {
    expect(daysBetween('2026-06-20', '2026-06-20')).toBe(0);
  });

  it('counts a full non-leap year', () => {
    expect(daysBetween('2026-01-01', '2027-01-01')).toBe(365);
  });

  it('counts a full leap year', () => {
    expect(daysBetween('2028-01-01', '2029-01-01')).toBe(366);
  });

  it('counts DST days as whole days despite the 23h/25h clock', () => {
    // The raw gaps here are 23h and 25h, not 24h — rounding must absorb both.
    expect(daysBetween(SHORT_DAY, '2026-03-30')).toBe(1);
    expect(daysBetween(LONG_DAY, '2026-10-26')).toBe(1);
    // A week straddling the short day is still 7 days, not 6.
    expect(daysBetween('2026-03-26', '2026-04-02')).toBe(7);
    expect(daysBetween('2026-10-22', '2026-10-29')).toBe(7);
  });

  it('agrees with addDays over a DST-spanning range', () => {
    expect(daysBetween('2026-03-01', addDays('2026-03-01', 60))).toBe(60);
    expect(daysBetween('2026-10-01', addDays('2026-10-01', 60))).toBe(60);
  });
});

describe('isSameDay', () => {
  it('compares ISO day strings', () => {
    expect(isSameDay('2026-06-20', '2026-06-20')).toBe(true);
    expect(isSameDay('2026-06-20', '2026-06-21')).toBe(false);
  });
});

describe('lastNDays', () => {
  it('returns n days ending at the given day, oldest first', () => {
    expect(lastNDays(3, '2026-06-20')).toEqual(['2026-06-18', '2026-06-19', '2026-06-20']);
  });

  it('returns just the end day for n = 1', () => {
    expect(lastNDays(1, '2026-06-20')).toEqual(['2026-06-20']);
  });

  it('returns an empty array for n = 0', () => {
    expect(lastNDays(0, '2026-06-20')).toEqual([]);
  });

  it('spans month boundaries', () => {
    expect(lastNDays(3, '2026-03-02')).toEqual(['2026-02-28', '2026-03-01', '2026-03-02']);
  });

  it('produces n distinct consecutive days across a DST change', () => {
    const days = lastNDays(7, '2026-03-31');
    expect(days).toHaveLength(7);
    expect(new Set(days).size).toBe(7);
    expect(days).toEqual([
      '2026-03-25',
      '2026-03-26',
      '2026-03-27',
      '2026-03-28',
      '2026-03-29',
      '2026-03-30',
      '2026-03-31',
    ]);
  });

  it('defaults its end day to today', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 5, 20, 12));
    expect(lastNDays(2)).toEqual(['2026-06-19', '2026-06-20']);
  });
});

describe('minutesToHm', () => {
  it('shows minutes only under an hour', () => {
    expect(minutesToHm(0)).toBe('0m');
    expect(minutesToHm(5)).toBe('5m');
    expect(minutesToHm(59)).toBe('59m');
  });

  it('drops the minutes on a whole hour', () => {
    expect(minutesToHm(60)).toBe('1h');
    expect(minutesToHm(120)).toBe('2h');
  });

  it('shows hours and minutes together', () => {
    expect(minutesToHm(90)).toBe('1h 30m');
    expect(minutesToHm(125)).toBe('2h 5m');
  });

  it('rounds fractional minutes', () => {
    expect(minutesToHm(90.4)).toBe('1h 30m');
    expect(minutesToHm(90.6)).toBe('1h 31m');
  });
});

describe('secToPace', () => {
  it('formats seconds per km as m:ss', () => {
    expect(secToPace(300)).toBe('5:00/km');
    expect(secToPace(305)).toBe('5:05/km');
    expect(secToPace(275)).toBe('4:35/km');
  });

  it('returns a dash for missing or non-finite input', () => {
    expect(secToPace(undefined)).toBe('—');
    expect(secToPace(0)).toBe('—');
    expect(secToPace(NaN)).toBe('—');
    expect(secToPace(Infinity)).toBe('—');
  });
});

describe('weekdayShort', () => {
  it('gives the same weekday for days exactly a week apart', () => {
    expect(weekdayShort('2026-06-20')).toBe(weekdayShort('2026-06-27'));
  });

  it('gives different weekdays for consecutive days', () => {
    expect(weekdayShort('2026-06-20')).not.toBe(weekdayShort('2026-06-21'));
  });

  it('is unaffected by a DST transition', () => {
    // 22 and 29 March are both Sundays, with BST starting on the 29th.
    expect(weekdayShort('2026-03-22')).toBe(weekdayShort(SHORT_DAY));
  });
});

describe('prettyDate', () => {
  it('includes the day of the month', () => {
    expect(prettyDate('2026-06-20')).toContain('20');
  });

  it('renders a non-empty string for a DST transition day', () => {
    expect(prettyDate(SHORT_DAY)).toContain('29');
  });
});
