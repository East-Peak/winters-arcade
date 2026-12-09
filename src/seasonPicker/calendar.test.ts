import { describe, expect, it } from 'vitest';
import { calendar, ownerBlurbCourseIds, validateCalendar } from './calendar';
import rings from '../../courses-src/rings.index.json';

describe('season calendar', () => {
  it('seeds the requested 37 races', () => {
    expect(calendar).toHaveLength(37);
    expect(calendar.filter((r) => r.group === 'season')).toHaveLength(26);
    expect(calendar.filter((r) => r.group === 'bring-it-back')).toHaveLength(10);
    expect(calendar.filter((r) => r.group === 'tutorial').map((r) => r.id)).toEqual([
      'early-birds',
    ]);
    expect(calendar.filter((r) => r.courseId).map((r) => [r.id, r.courseId])).toEqual([
      ['berkeley-hills-road-race', 'berkeley'],
      ['pescadero-coastal-classic', 'pescadero'],
      ['winters-road-race', 'winters'],
    ]);
    expect(calendar.find((r) => r.id === 'berkeley-hills-road-race')?.ringId).toBe(
      'berkeley-hills',
    );
    expect(validateCalendar(calendar)).toEqual(calendar);
  });
  it('keeps the official Helen Pool criterium in its original position', () => {
    const index = calendar.findIndex((r) => r.id === 'helen-pool-fourth-of-july-criterium');
    expect(index).toBeGreaterThan(0);
    expect(calendar[index - 1]?.id).toBe('dash-for-cash');
    expect(calendar[index + 1]?.id).toBe('pescadero-coastal-classic');
    expect(calendar[index]).toMatchObject({
      id: 'helen-pool-fourth-of-july-criterium',
      name: 'Helen Pool 4th of July Criterium',
      kind: 'criterium',
      month: 7,
      day: 4,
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
    expect(calendar[index]).toMatchObject({
      id: 'winters-criterium',
      name: 'Winters Criterium',
      kind: 'criterium',
      month: 8,
      day: 21,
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
      'tour-de-nez': 'tour-de-nez',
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
  it('has a course outline for every race', () => {
    expect(calendar.filter((r) => r.ringId === null)).toEqual([]);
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
    { month: 2, day: 29 },
    { infoLink: 'javascript:alert(1)' },
    { place: 5 },
    { promoter: '' },
    { blurb: null },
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
  it('allows unknown kinds and month-only dates', () => {
    expect(() =>
      validateCalendar([{ ...calendar[0], kind: null, month: 2, day: 28 }]),
    ).not.toThrow();
    expect(() => validateCalendar([{ ...calendar[0], month: 2, day: null }])).not.toThrow();
  });
});

it('matches all 26 season facts from the owner ROWS table', () => {
  const expected = [
    [
      1,
      23,
      'Sacramento',
      'UC Davis',
      'https://ncnca.org/event/cal-aggie-criterium-2/',
      null,
      'Flat park oval with a back chicane.',
    ],
    [
      1,
      24,
      'Davis',
      'UC Davis',
      'https://ncnca.org/event/uc-davis-flatlands-circuit-3/',
      null,
      'Pancake-flat airport circuit. Wind is the only feature.',
    ],
    [
      2,
      13,
      'Coalinga',
      'Velo Promo',
      'https://ncnca.org/event/cantua-creek-road-race-7/',
      null,
      'Out and back on a closed highway. Flat, windy, uphill finish.',
    ],
    [
      2,
      21,
      'Copperopolis',
      'Velo Promo',
      'https://ncnca.org/event/copper-valley-circuit-race-7/',
      null,
      'Out and back on a divided road.',
    ],
    [
      2,
      27,
      'Snelling',
      'Velo Promo',
      'https://ncnca.org/event/snelling-road-race-6/',
      null,
      'Bumpy rolling loop through the almond blossom.',
    ],
    [
      3,
      13,
      'Sacramento',
      'Sacramento Golden Wheelmen',
      'https://ncnca.org/event/sgw-land-park-criterium-4/',
      'https://www.bikereg.com/land-park-criterium',
      'Wooded city park, long right-hander at the start.',
    ],
    [
      3,
      14,
      'Zamora',
      'Sacramento Golden Wheelmen',
      'https://ncnca.org/event/sgw-bariani-road-race-4/',
      'https://www.bikereg.com/bariani-road-race',
      'Farm-road loop, crosswind echelons, a short uphill kick.',
    ],
    [
      3,
      20,
      'Los Gatos',
      'San Jose Bicycle Club',
      'https://ncnca.org/event/los-gatos-roofing-cats-hill-classic/',
      null,
      'Six corners and a wall: 100 m at up to 23 percent.',
    ],
    [
      3,
      21,
      'Santa Cruz',
      'Velo Promo',
      'https://ncnca.org/event/santa-cruz-classic-criterium-4/',
      null,
      'Beach Hill, a hairpin, the river.',
    ],
    [
      3,
      27,
      'Milton',
      'Velo Promo',
      'https://ncnca.org/event/copperopolis-road-race-6/',
      null,
      'Terrible pavement, a brutal climb, a reservoir.',
    ],
    [
      4,
      17,
      'Orinda',
      'Berkeley Bicycle Club',
      'https://berkeleyomnium.com/berkeley-hills-road-race',
      'https://www.bikereg.com/berkeley',
      'Two reservoirs and the three Bears. Papa Bear to the line.',
    ],
    [
      4,
      18,
      'Berkeley',
      'Berkeley Bicycle Club',
      'https://berkeleyomnium.com',
      'https://www.bikereg.com/berkeley',
      'Downtown and campus. The course changes each year.',
    ],
    [
      5,
      1,
      'Rancho Cordova',
      'Rio Strada Racing',
      'https://ncnca.org/event/golden-state-race-series-criterium-4/',
      null,
      'Business-park criterium, first day of the series.',
    ],
    [
      5,
      2,
      'Rancho Cordova',
      'Rio Strada Racing',
      'https://ncnca.org/event/golden-state-race-series-circuit-4/',
      null,
      'Business-park circuit.',
    ],
    [
      5,
      8,
      'Meadow Vista',
      'Body Concepts',
      'https://ncnca.org/event/winchester-circuit-race-8/',
      null,
      'Rolling wooded circuit, finish on a rise.',
    ],
    [
      5,
      29,
      'Oakdale',
      'Velo Promo',
      'https://ncnca.org/event/regalado-road-race-6/',
      null,
      'Flat farm loop, hot, a sprint finish.',
    ],
    [
      6,
      12,
      'Pleasanton',
      'Christian Cycling',
      'https://ncnca.org/event/dash-for-cash-6/',
      null,
      'Four corners in a business park.',
    ],
    [
      7,
      4,
      'Davis',
      'Davis Bike Club',
      'https://ncnca.org/event/helen-pool-fourth-of-july-criterium-3/',
      null,
      'Downtown storefronts on the Fourth.',
    ],
    [
      7,
      17,
      'Pescadero',
      'Alto Velo',
      'https://ncnca.org/event/avrt-pescadero-road-race-3/',
      null,
      'Come for the eye bleeding climb, stay for the garlic bread.',
    ],
    [
      8,
      1,
      'Altamont',
      'Velo Promo (Team Fremont partner)',
      'https://ncnca.org/event/patterson-pass-road-race-6/',
      null,
      'Mountain loop through the wind farm, uphill finish.',
    ],
    [
      8,
      8,
      'Livermore',
      'Velo Promo',
      'https://ncnca.org/event/shea-center-criterium-3/',
      null,
      'Four right turns, slight uphill finish.',
    ],
    [
      8,
      21,
      'Winters',
      'Davis Bike Club',
      'https://ncnca.org/event/winters-criterium-2/',
      null,
      'Small-town downtown, the day before the road race.',
    ],
    [
      8,
      22,
      'Winters',
      'Dolce Vita Racing and Velo Promo',
      'https://ncnca.org/event/winters-road-race-4/',
      null,
      'Orchards, heat and the Cantelow climb.',
    ],
    [
      9,
      5,
      'Sand City',
      'Monterey Bay Racing Team',
      'https://mbrt.bike/sand-city-crit/',
      null,
      'Ten corners among the dunes.',
    ],
    [
      9,
      6,
      'San Francisco',
      'Super Sprinkles and Velo Promo',
      'https://ncnca.org/event/il-giro-di-san-francisco/',
      null,
      'Labor Day on the waterfront. Six corners.',
    ],
    [
      9,
      19,
      'Oakland',
      'KaiVelo and Velo Promo',
      'https://ncnca.org/event/oakland-grand-prix-6/',
      null,
      'Downtown streets.',
    ],
  ];
  expect(
    calendar
      .filter((r) => r.group === 'season')
      .map((r) => [r.month, r.day, r.place, r.promoter, r.infoLink, r.registrationLink, r.blurb]),
  ).toEqual(expected);
  expect(
    calendar
      .filter((r) => r.group !== 'season')
      .every(
        (r) =>
          r.month === null && r.day === null && r.infoLink === null && r.registrationLink === null,
      ),
  ).toBe(true);
});

it('uses the mock race types for every season entry', () => {
  expect(calendar.filter((r) => r.group === 'season').map((r) => r.kind)).toEqual([
    'criterium',
    'circuit',
    'road',
    'circuit',
    'road',
    'criterium',
    'road',
    'criterium',
    'criterium',
    'road',
    'road',
    'criterium',
    'criterium',
    'circuit',
    'circuit',
    'road',
    'criterium',
    'criterium',
    'road',
    'road',
    'criterium',
    'criterium',
    'road',
    'criterium',
    'criterium',
    'criterium',
  ]);
});

it('only allows Pescadero to supply owner-written course blurbs', () => {
  expect(ownerBlurbCourseIds).toEqual(['pescadero']);
});
