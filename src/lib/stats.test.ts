import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  activeSupplements,
  computeStreak,
  focusMinutesOn,
  minutesOn,
  recoveryColor,
  recoveryLabel,
  studyDays,
  supplementPhase,
} from './stats';
import { makeData, makeSession, makeStudy, makeSupplement } from '../test/factories';

/** Freeze "today" so streak maths is deterministic. */
function freezeToday(y: number, m: number, d: number) {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(y, m - 1, d, 12));
}

afterEach(() => {
  vi.useRealTimers();
});

describe('studyDays', () => {
  it('is empty for empty data', () => {
    expect(studyDays(makeData()).size).toBe(0);
  });

  it('collects days from focus sessions and study entries', () => {
    const data = makeData({
      sessions: [makeSession('2026-06-18', 30)],
      study: [makeStudy('2026-06-19', 45)],
    });
    expect([...studyDays(data)].sort()).toEqual(['2026-06-18', '2026-06-19']);
  });

  it('deduplicates a day logged in both collections', () => {
    const data = makeData({
      sessions: [makeSession('2026-06-20', 30)],
      study: [makeStudy('2026-06-20', 45)],
    });
    expect([...studyDays(data)]).toEqual(['2026-06-20']);
  });

  it('ignores zero-minute sessions and entries', () => {
    const data = makeData({
      sessions: [makeSession('2026-06-18', 0)],
      study: [makeStudy('2026-06-19', 0)],
    });
    expect(studyDays(data).size).toBe(0);
  });
});

describe('computeStreak', () => {
  it('reports nothing for empty data', () => {
    freezeToday(2026, 6, 20);
    expect(computeStreak(makeData())).toEqual({ current: 0, longest: 0, studiedToday: false });
  });

  it('counts consecutive days ending today', () => {
    freezeToday(2026, 6, 20);
    const data = makeData({
      study: [makeStudy('2026-06-18', 30), makeStudy('2026-06-19', 30), makeStudy('2026-06-20', 30)],
    });
    expect(computeStreak(data)).toMatchObject({ current: 3, studiedToday: true });
  });

  it('keeps the streak alive when today has not been logged yet', () => {
    freezeToday(2026, 6, 20);
    const data = makeData({
      study: [makeStudy('2026-06-18', 30), makeStudy('2026-06-19', 30)],
    });
    // The day is not over, so yesterday's streak should not read as broken.
    expect(computeStreak(data)).toMatchObject({ current: 2, studiedToday: false });
  });

  it('breaks the streak once a full day has been missed', () => {
    freezeToday(2026, 6, 20);
    const data = makeData({
      study: [makeStudy('2026-06-17', 30), makeStudy('2026-06-18', 30)],
    });
    // Yesterday (19th) is missing, so nothing current survives.
    expect(computeStreak(data)).toMatchObject({ current: 0, studiedToday: false });
  });

  it('counts only the run touching today, not an earlier longer one', () => {
    freezeToday(2026, 6, 20);
    const data = makeData({
      study: [
        makeStudy('2026-06-01', 30),
        makeStudy('2026-06-02', 30),
        makeStudy('2026-06-03', 30),
        makeStudy('2026-06-04', 30),
        makeStudy('2026-06-20', 30),
      ],
    });
    expect(computeStreak(data)).toMatchObject({ current: 1, longest: 4, studiedToday: true });
  });

  it('reports longest as at least the current streak', () => {
    freezeToday(2026, 6, 20);
    const data = makeData({
      study: [makeStudy('2026-06-19', 30), makeStudy('2026-06-20', 30)],
    });
    const streak = computeStreak(data);
    expect(streak.longest).toBeGreaterThanOrEqual(streak.current);
    expect(streak.longest).toBe(2);
  });

  it('counts a focus session as a study day', () => {
    freezeToday(2026, 6, 20);
    const data = makeData({ sessions: [makeSession('2026-06-20', 25)] });
    expect(computeStreak(data)).toMatchObject({ current: 1, studiedToday: true });
  });

  it('does not count a zero-minute session as a study day', () => {
    freezeToday(2026, 6, 20);
    const data = makeData({ sessions: [makeSession('2026-06-20', 0)] });
    expect(computeStreak(data)).toMatchObject({ current: 0, studiedToday: false });
  });

  it('counts a single day logged twice as one day of streak', () => {
    freezeToday(2026, 6, 20);
    const data = makeData({
      sessions: [makeSession('2026-06-20', 30)],
      study: [makeStudy('2026-06-20', 30)],
    });
    expect(computeStreak(data)).toMatchObject({ current: 1, longest: 1 });
  });

  it('spans a month boundary', () => {
    freezeToday(2026, 7, 1);
    const data = makeData({
      study: [makeStudy('2026-06-29', 30), makeStudy('2026-06-30', 30), makeStudy('2026-07-01', 30)],
    });
    expect(computeStreak(data)).toMatchObject({ current: 3, longest: 3 });
  });

  it('spans a year boundary', () => {
    freezeToday(2027, 1, 1);
    const data = makeData({
      study: [makeStudy('2026-12-31', 30), makeStudy('2027-01-01', 30)],
    });
    expect(computeStreak(data)).toMatchObject({ current: 2, longest: 2 });
  });

  it('keeps a past streak intact across the spring DST change', () => {
    // 29 March 2026 is a 23-hour day; a run over it is still consecutive.
    freezeToday(2026, 6, 20);
    const data = makeData({
      study: [
        makeStudy('2026-03-28', 30),
        makeStudy('2026-03-29', 30),
        makeStudy('2026-03-30', 30),
        makeStudy('2026-03-31', 30),
      ],
    });
    expect(computeStreak(data).longest).toBe(4);
  });

  it('keeps a past streak intact across the autumn DST change', () => {
    // 25 October 2026 is a 25-hour day.
    freezeToday(2026, 12, 20);
    const data = makeData({
      study: [
        makeStudy('2026-10-24', 30),
        makeStudy('2026-10-25', 30),
        makeStudy('2026-10-26', 30),
        makeStudy('2026-10-27', 30),
      ],
    });
    expect(computeStreak(data).longest).toBe(4);
  });
});

describe('minutesOn', () => {
  it('is zero for a day with nothing logged', () => {
    expect(minutesOn(makeData(), '2026-06-20')).toBe(0);
  });

  it('sums focus sessions and study entries for that day only', () => {
    const data = makeData({
      sessions: [makeSession('2026-06-20', 30), makeSession('2026-06-19', 90)],
      study: [makeStudy('2026-06-20', 45), makeStudy('2026-06-18', 60)],
    });
    expect(minutesOn(data, '2026-06-20')).toBe(75);
  });
});

describe('focusMinutesOn', () => {
  it('counts only focus sessions, ignoring study entries', () => {
    const data = makeData({
      sessions: [makeSession('2026-06-20', 30)],
      study: [makeStudy('2026-06-20', 45)],
    });
    expect(focusMinutesOn(data, '2026-06-20')).toBe(30);
  });

  it('sums multiple sessions on the same day', () => {
    const data = makeData({
      sessions: [makeSession('2026-06-20', 30), makeSession('2026-06-20', 25)],
    });
    expect(focusMinutesOn(data, '2026-06-20')).toBe(55);
  });
});

describe('recoveryColor / recoveryLabel', () => {
  it.each([
    [100, 'Green'],
    [67, 'Green'],
    [66, 'Yellow'],
    [34, 'Yellow'],
    [33, 'Red'],
    [0, 'Red'],
  ])('scores %i as %s', (score, label) => {
    expect(recoveryLabel(score)).toBe(label);
  });

  it('uses a distinct colour per band', () => {
    const colors = new Set([recoveryColor(80), recoveryColor(50), recoveryColor(10)]);
    expect(colors.size).toBe(3);
  });

  it('switches colour exactly at the band boundaries', () => {
    expect(recoveryColor(67)).not.toBe(recoveryColor(66));
    expect(recoveryColor(34)).not.toBe(recoveryColor(33));
  });
});

describe('supplementPhase', () => {
  const cycled = (patch = {}) =>
    makeSupplement({ cycle: { onWeeks: 8, offWeeks: 4, startDate: '2026-01-01' }, ...patch });

  it('returns null for a supplement with no cycle', () => {
    expect(supplementPhase(makeSupplement(), '2026-06-20')).toBeNull();
  });

  it('is on from the first day of the cycle', () => {
    expect(supplementPhase(cycled(), '2026-01-01')).toEqual({
      on: true,
      weekInCycle: 0,
      cycleWeeks: 12,
      daysLeftInPhase: 56,
    });
  });

  it('is still on for the last day of the on-phase', () => {
    // Day 55 of 0-indexed elapsed days — the 56th and final "on" day.
    expect(supplementPhase(cycled(), '2026-02-25')).toMatchObject({
      on: true,
      daysLeftInPhase: 1,
    });
  });

  it('flips off on the first day of the off-phase', () => {
    expect(supplementPhase(cycled(), '2026-02-26')).toMatchObject({
      on: false,
      weekInCycle: 8,
      daysLeftInPhase: 28,
    });
  });

  it('is still off on the last day of the off-phase', () => {
    expect(supplementPhase(cycled(), '2026-03-25')).toMatchObject({
      on: false,
      daysLeftInPhase: 1,
    });
  });

  it('wraps back on at the start of the next cycle', () => {
    // 84 days after 1 Jan restarts the 12-week cycle.
    expect(supplementPhase(cycled(), '2026-03-26')).toMatchObject({
      on: true,
      weekInCycle: 0,
      daysLeftInPhase: 56,
    });
  });

  it('reports days until the cycle starts for a future start date', () => {
    const supp = cycled({ cycle: { onWeeks: 8, offWeeks: 4, startDate: '2026-06-25' } });
    expect(supplementPhase(supp, '2026-06-20')).toEqual({
      on: false,
      weekInCycle: 0,
      cycleWeeks: 12,
      daysLeftInPhase: 5,
    });
  });

  it('handles an always-on cycle with no off weeks', () => {
    const supp = cycled({ cycle: { onWeeks: 4, offWeeks: 0, startDate: '2026-01-01' } });
    expect(supplementPhase(supp, '2026-06-20')).toMatchObject({ on: true });
  });

  it('counts elapsed days correctly across the spring DST change', () => {
    // 1 Mar → 5 Apr is 35 whole days (week 5), even though the clocks moved.
    const supp = cycled({ cycle: { onWeeks: 8, offWeeks: 4, startDate: '2026-03-01' } });
    expect(supplementPhase(supp, '2026-04-05')).toMatchObject({ weekInCycle: 5, on: true });
  });

  it('flips phase on the right day across the spring DST change', () => {
    // 4 weeks on from 1 Mar means the off-phase starts on 29 Mar, the 23h day.
    const supp = cycled({ cycle: { onWeeks: 4, offWeeks: 4, startDate: '2026-03-01' } });
    expect(supplementPhase(supp, '2026-03-28')).toMatchObject({ on: true });
    expect(supplementPhase(supp, '2026-03-29')).toMatchObject({ on: false });
  });

  it('counts elapsed days correctly across the autumn DST change', () => {
    const supp = cycled({ cycle: { onWeeks: 8, offWeeks: 4, startDate: '2026-10-01' } });
    expect(supplementPhase(supp, '2026-11-05')).toMatchObject({ weekInCycle: 5, on: true });
  });
});

describe('activeSupplements', () => {
  it('includes a supplement with no cycle', () => {
    const data = makeData({ supplements: [makeSupplement({ id: 'a' })] });
    expect(activeSupplements(data, '2026-06-20').map((s) => s.id)).toEqual(['a']);
  });

  it('excludes an archived supplement even when its phase is on', () => {
    const data = makeData({
      supplements: [
        makeSupplement({ id: 'a', archived: true }),
        makeSupplement({ id: 'b', archived: false }),
      ],
    });
    expect(activeSupplements(data, '2026-06-20').map((s) => s.id)).toEqual(['b']);
  });

  it('excludes a cycled supplement during its off-phase', () => {
    const data = makeData({
      supplements: [
        makeSupplement({ id: 'on', cycle: { onWeeks: 8, offWeeks: 4, startDate: '2026-01-01' } }),
        makeSupplement({ id: 'off', cycle: { onWeeks: 1, offWeeks: 4, startDate: '2026-01-01' } }),
      ],
    });
    expect(activeSupplements(data, '2026-01-10').map((s) => s.id)).toEqual(['on']);
  });

  it('excludes a supplement whose cycle has not started yet', () => {
    const data = makeData({
      supplements: [
        makeSupplement({ id: 'future', cycle: { onWeeks: 4, offWeeks: 4, startDate: '2026-12-01' } }),
      ],
    });
    expect(activeSupplements(data, '2026-06-20')).toEqual([]);
  });

  it('defaults to today', () => {
    freezeToday(2026, 6, 20);
    const data = makeData({ supplements: [makeSupplement({ id: 'a' })] });
    expect(activeSupplements(data).map((s) => s.id)).toEqual(['a']);
  });
});
