import { describe, expect, it } from 'vitest';

// A guard, not a feature test. Several date/stats tests only have teeth in a
// zone that observes DST, and an earlier attempt to pin the zone via Vitest's
// `test.env` silently left the suite in UTC — every DST test still passed while
// proving nothing. If TZ stops being applied (see the `test` npm script), this
// fails loudly instead.
describe('test timezone', () => {
  it('is Europe/London with real DST rules applied', () => {
    expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe('Europe/London');
  });

  it('has a 23-hour day when the clocks go forward', () => {
    const ms = new Date(2026, 2, 30).getTime() - new Date(2026, 2, 29).getTime();
    expect(ms).toBe(23 * 3_600_000);
  });

  it('has a 25-hour day when the clocks go back', () => {
    const ms = new Date(2026, 9, 26).getTime() - new Date(2026, 9, 25).getTime();
    expect(ms).toBe(25 * 3_600_000);
  });
});
