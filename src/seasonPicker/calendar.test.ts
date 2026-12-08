import { describe, expect, it } from 'vitest';
import { calendar, validateCalendar } from './calendar';

describe('season calendar', () => {
  it('seeds only the requested 38 races with unknown facts left null', () => {
    expect(calendar).toHaveLength(38);
    expect(calendar.filter((r) => r.group === 'season')).toHaveLength(26);
    expect(calendar.filter((r) => r.group === 'bring-it-back')).toHaveLength(11);
    expect(calendar.filter((r) => r.group === 'tutorial').map((r) => r.id)).toEqual([
      'early-birds',
    ]);
    expect(
      calendar.every((r) => r.month === null && r.day === null && r.registrationLink === null),
    ).toBe(true);
    expect(calendar.filter((r) => r.courseId).map((r) => [r.id, r.courseId])).toEqual([
      ['berkeley-hills-road-race', 'berkeley'],
      ['winters-road-race', 'winters'],
    ]);
    expect(calendar.find((r) => r.id === 'berkeley-hills-road-race')?.ringId).toBe(
      'berkeley-hills',
    );
    expect(validateCalendar(calendar)).toEqual(calendar);
  });
  it.each([
    { id: 'Bad ID' },
    { kind: 'track' },
    { month: 13 },
    { month: 2, day: 30 },
    { month: 4, day: 31 },
    { day: 0 },
    { day: 1.5 },
    { month: null, day: 4 },
    { registrationLink: 'http://example.com' },
    { registrationLink: 'https://' },
    { group: 'other' },
    { courseId: 'missing' },
  ])('rejects malformed data %j', (patch) => {
    expect(() => validateCalendar([{ ...calendar[0], ...patch }])).toThrow();
  });
  it('rejects duplicate ids and non-arrays', () => {
    expect(() => validateCalendar([calendar[0], calendar[0]])).toThrow(/duplicate/i);
    expect(() => validateCalendar(null)).toThrow();
  });
  it('allows unknown kinds, month-only dates, and February 29 without a year', () => {
    expect(() =>
      validateCalendar([{ ...calendar[0], kind: null, month: 2, day: 29 }]),
    ).not.toThrow();
    expect(() => validateCalendar([{ ...calendar[0], month: 2, day: null }])).not.toThrow();
  });
});
