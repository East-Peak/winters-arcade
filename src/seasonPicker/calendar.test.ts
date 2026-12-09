import { describe, expect, it } from 'vitest';
import { calendar, validateCalendar } from './calendar';
import rings from '../../courses-src/rings.index.json';

describe('season calendar', () => {
  it('seeds only the requested 37 races with unknown facts left null', () => {
    expect(calendar).toHaveLength(37);
    expect(calendar.filter((r) => r.group === 'season')).toHaveLength(26);
    expect(calendar.filter((r) => r.group === 'bring-it-back')).toHaveLength(10);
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
  it('keeps the renamed Fourth of July criterium in its original position', () => {
    const index = calendar.findIndex((r) => r.id === 'helen-pool-fourth-of-july-criterium');
    expect(index).toBeGreaterThan(0);
    expect(calendar[index - 1]?.id).toBe('dash-for-cash');
    expect(calendar[index + 1]?.id).toBe('pescadero-coastal-classic');
    expect(calendar[index]).toEqual({
      id: 'helen-pool-fourth-of-july-criterium',
      name: 'Helen Pool 4th of July Criterium',
      kind: 'criterium',
      month: null,
      day: null,
      registrationLink: null,
      courseId: null,
      ringId: 'helen-pool-fourth-of-july-criterium',
      group: 'season',
    });
  });
  it('places Winters Criterium immediately before Winters Road Race', () => {
    const index = calendar.findIndex((r) => r.id === 'winters-criterium');
    expect(index).toBeGreaterThan(0);
    expect(calendar[index + 1]?.id).toBe('winters-road-race');
    expect(calendar[index]).toEqual({
      id: 'winters-criterium',
      name: 'Winters Criterium',
      kind: 'criterium',
      month: null,
      day: null,
      registrationLink: null,
      courseId: null,
      ringId: 'winters-criterium',
      group: 'season',
    });
  });
  it('uses the available course outlines for the corresponding races', () => {
    const expectedRings = {
      'winters-criterium': 'winters-criterium',
      'san-francisco-grand-prix': 'san-francisco-grand-prix',
      'bariani-road-race': 'bariani',
      'copperopolis-road-race': 'copperopolis',
      'patterson-pass-road-race': 'patterson-pass',
      'mount-hamilton-classic': 'mount-hamilton',
      'san-ardo-road-race': 'san-ardo',
      'henleyville-road-race': 'henleyville',
      'cantua-creek-road-race': 'cantua-creek',
      'snelling-road-race': 'snelling',
      'regalado-road-race': 'regalado',
      'pine-flat-road-race': 'pine-flat',
      'golden-state-criterium': 'golden-state-criterium',
      'golden-state-circuit-race': 'golden-state-circuit-race',
      'oakland-grand-prix': 'oakland-grand-prix',
      'winters-road-race': 'winters',
      'berkeley-hills-road-race': 'berkeley-hills',
      'pescadero-coastal-classic': 'pescadero',
      'cherry-pie-criterium': 'cherry-pie',
      'nevada-city-classic': 'nevada-city',
      'burlingame-criterium': 'burlingame',
      'watsonville-criterium': 'watsonville',
      'early-birds': 'early-birds',
      'cal-aggie-criterium': 'cal-aggie-criterium',
      'sgw-land-park-criterium': 'sgw-land-park-criterium',
      'cats-hill-classic': 'cats-hill-classic',
      'santa-cruz-classic-criterium': 'santa-cruz-classic-criterium',
      'berkeley-streets-criterium': 'berkeley-streets-criterium',
      'uc-davis-flatlands-circuit': 'uc-davis-flatlands-circuit',
      'copper-valley-circuit-race': 'copper-valley-circuit-race',
      'winchester-circuit-race': 'winchester-circuit-race',
      'dash-for-cash': 'dash-for-cash',
      'helen-pool-fourth-of-july-criterium': 'helen-pool-fourth-of-july-criterium',
      'shea-center-criterium': 'shea-center-criterium',
      'sand-city-criterium': 'sand-city-criterium',
      'il-giro-di-san-francisco': 'il-giro-di-san-francisco',
    };
    expect(
      Object.fromEntries(calendar.filter((r) => r.ringId !== null).map((r) => [r.id, r.ringId])),
    ).toEqual(expectedRings);
  });
  it('references an indexed course for every non-null ring', () => {
    const courseIds = rings.courses.map((course) => course.id);
    for (const race of calendar) {
      if (race.ringId !== null) expect(courseIds, race.id).toContain(race.ringId);
    }
  });
  it('lists the 1 race still missing course outlines', () => {
    expect(calendar.filter((r) => r.ringId === null)).toHaveLength(1);
    expect(calendar.filter((r) => r.ringId === null).map((r) => r.id)).toEqual(['tour-de-nez']);
  });
  it('uses the Early Birds criterium as the tutorial', () => {
    expect(calendar.find((r) => r.id === 'early-birds')).toMatchObject({
      group: 'tutorial',
      kind: 'criterium',
      ringId: 'early-birds',
    });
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
