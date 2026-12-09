import { describe, expect, it } from 'vitest';
import berkeley from '../../courses-src/berkeley-hills/course.json';
import { parseSource, resolveFacts } from './source';

const clone = () => JSON.parse(JSON.stringify(berkeley)) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

describe('parseSource', () => {
  it('accepts the Berkeley Hills course file', () => {
    expect(parseSource(berkeley).id).toBe('berkeley-hills');
  });

  it('carries the event card', () => {
    const { event } = parseSource(berkeley);
    expect(event).toMatchObject({
      name: 'Berkeley Hills Road Race',
      promoter: 'Berkeley Bicycle Club',
      place: 'Orinda, CA',
      since: 'since 1957',
      link: 'https://berkeleyomnium.com/berkeley-hills-road-race',
    });
  });

  it('gives every fact a source that the file declares', () => {
    const src = parseSource(berkeley);
    const facts = [
      src.route,
      src.start,
      src.finish,
      src.feedZone,
      ...src.sections,
      ...src.climbs,
      ...src.landmarks,
      src.event,
    ];
    for (const f of facts) expect(Object.keys(src.sources)).toContain(f.source);
  });

  it('reads the marked junction turns, each with a source, in lap metres', () => {
    const src = parseSource(berkeley);
    expect(src.junctions.map((j) => j.id)).toEqual([
      'castro-ranch-road',
      'alhambra-valley-road',
      'bear-creek-road',
    ]);
    for (const j of src.junctions) expect(Object.keys(src.sources)).toContain(j.source);
    const f = resolveFacts(src, 30116);
    expect(f.junctions[0]!.atM).toBeCloseTo((5.4 / 18.76) * 30116, 0);
    expect(f.features['junction:castro-ranch-road']).toBe(f.junctions[0]!.atM);
  });

  it('takes a course file with no junctions, and refuses one outside the lap', () => {
    const none = clone();
    delete none['junctions'];
    expect(parseSource(none).junctions).toEqual([]);
    const bad = clone();
    bad.junctions[0].at = 99;
    expect(() => parseSource(bad)).toThrow(/junction "castro-ranch-road"/);
  });

  it('reads the rank of each climb, and a hand-set game length', () => {
    const src = parseSource(berkeley);
    const rank = Object.fromEntries(src.climbs.map((c) => [c.id, c.rank]));
    expect(rank).toEqual({
      'castro-ranch': 'named',
      'mama-bear': 'named',
      'papa-bear': 'decisive',
      'baby-bear': 'kicker',
    });
    const f = resolveFacts(src, 30116);
    expect(f.climbs.find((c) => c.id === 'papa-bear')!.rank).toBe('decisive');
    const set = clone();
    set.climbs[2].gameLengthM = 640;
    expect(resolveFacts(parseSource(set), 30116).climbs[2]!.gameLengthM).toBe(640);
  });

  it('rejects a rank it does not know, and a game length the engine cannot ride', () => {
    const bad = clone();
    bad.climbs[0].rank = 'epic';
    expect(() => parseSource(bad)).toThrow(/climb "castro-ranch".*rank/);
    for (const v of [0, -50, 123]) {
      const len = clone();
      len.climbs[0].gameLengthM = v;
      expect(() => parseSource(len)).toThrow(/gameLengthM/);
    }
  });

  it('rejects a section with a gap before it', () => {
    const bad = clone();
    bad.sections[3].from = 8.0;
    expect(() => parseSource(bad)).toThrow(/alhambra-valley-road.*start/);
  });

  it('rejects sections that stop short of the lap', () => {
    const bad = clone();
    bad.sections.pop();
    expect(() => parseSource(bad)).toThrow(/end of the lap/);
  });

  it('rejects a kind it does not know', () => {
    const bad = clone();
    bad.sections[0].kind = 'cobbles';
    expect(() => parseSource(bad)).toThrow(/cobbles/);
  });

  it('needs exactly one main climb', () => {
    const none = clone();
    delete none.climbs[2].main;
    expect(() => parseSource(none)).toThrow(/main climb/);
    const two = clone();
    two.climbs[1].main = true;
    expect(() => parseSource(two)).toThrow(/main climb/);
  });

  it('rejects a finish past the lap', () => {
    const bad = clone();
    bad.finish.at = 19;
    expect(() => parseSource(bad)).toThrow(/finish/);
  });

  it('rejects a fact without a source note', () => {
    const bad = clone();
    delete bad.sections[2].source;
    expect(() => parseSource(bad)).toThrow(/source/);
  });
});

describe('water', () => {
  it('reads the reservoirs: a stretch of route, the side, and the shore at each place along it', () => {
    const { water } = parseSource(berkeley);
    expect(water.map((w) => w.id)).toEqual(['san-pablo-reservoir', 'briones-reservoir']);
    const san = water[0]!;
    expect(san).toMatchObject({ name: 'San Pablo Reservoir', side: 'right', from: 500, to: 7500 });
    expect(san.shore[0]).toEqual([500, 600, 800]);
    expect(san.shore.at(-1)![0]).toBe(7500);
  });

  it('gives each body a source the file declares, and takes a file with no water', () => {
    const c = clone();
    c.water[0].source = 'nowhere';
    expect(() => parseSource(c)).toThrow(/water "san-pablo-reservoir" cites source "nowhere"/);
    const none = clone();
    delete none.water;
    expect(parseSource(none).water).toEqual([]);
  });

  it('refuses a side that is not left or right, a stretch that runs backward, and a shore off the stretch', () => {
    const side = clone();
    side.water[0].side = 'under';
    expect(() => parseSource(side)).toThrow(/side/);
    const back = clone();
    back.water[0].to = 100;
    expect(() => parseSource(back)).toThrow(/ends before it starts/);
    const off = clone();
    off.water[0].shore[1][0] = 9000;
    expect(() => parseSource(off)).toThrow(/shore/);
    const order = clone();
    order.water[0].shore[2][0] = 650;
    expect(() => parseSource(order)).toThrow(/in order/);
  });

  it('refuses a far shore that is not beyond the near one', () => {
    const c = clone();
    c.water[1].shore[3][2] = c.water[1].shore[3][1];
    expect(() => parseSource(c)).toThrow(/far shore/);
  });
});

describe('resolveFacts', () => {
  const facts = resolveFacts(parseSource(berkeley), 30116);

  it('stretches the organizer miles over the measured route length', () => {
    expect(facts.lapM).toBe(30116);
    const mama = facts.sections.find((s) => s.id === 'mama-bear')!;
    expect(mama.fromM).toBeCloseTo((11.9 / 18.76) * 30116, 6);
    expect(facts.sections[facts.sections.length - 1]!.toM).toBe(30116);
  });

  it('names the features that hand touches anchor to', () => {
    expect(facts.features['finish']).toBeCloseTo((15.6 / 18.76) * 30116, 6);
    expect(facts.features['climb:papa-bear:foot']).toBeCloseTo((14.6 / 18.76) * 30116, 6);
    expect(facts.features['climb:papa-bear:summit']).toBeCloseTo((15.6 / 18.76) * 30116, 6);
    expect(facts.features['section:mama-bear:end']).toBeCloseTo((12.6 / 18.76) * 30116, 6);
    expect(facts.features['landmark:briones-dam']).toBeDefined();
    expect(facts.features['feed']).toBe(facts.features['climb:papa-bear:foot']);
  });

  it('keeps metres as they are when the file is in metres', () => {
    const src = parseSource({
      ...clone(),
      units: 'meters',
      route: { ...berkeley.route, lapLength: 1000 },
      start: { ...berkeley.start, at: 0 },
      finish: { ...berkeley.finish, at: 900 },
      feedZone: { ...berkeley.feedZone, at: 600 },
      sections: [{ id: 'a', name: 'A', from: 0, to: 1000, kind: 'rolling', source: 'gpx' }],
      climbs: [{ id: 'c', name: 'C', foot: 500, summit: 700, main: true, source: 'gpx' }],
      landmarks: [],
    });
    const f = resolveFacts(src, 1019);
    expect(f.lapM).toBe(1000);
    expect(f.features['finish']).toBe(900);
  });
});

it('accepts an optional promoter article and rejects other values', () => {
  const src = clone();
  src.event.promoterArticle = '';
  expect(parseSource(src).event).toMatchObject({ promoterArticle: '' });
  src.event.promoterArticle = 'the';
  expect(parseSource(src).event).toMatchObject({ promoterArticle: 'the' });
  for (const bad of [false, 1, null, 'a']) {
    src.event.promoterArticle = bad;
    expect(() => parseSource(src)).toThrow(/promoterArticle/);
  }
});

it('accepts optional dedication text through 80 characters', () => {
  for (const dedication of ['In honor of our community', 'x'.repeat(80), '🚲'.repeat(80)]) {
    const src = clone();
    src.event.dedication = dedication;
    expect(parseSource(src).event).toMatchObject({ dedication });
  }
});
it.each(['', '   ', 'x'.repeat(81), '🚲'.repeat(81), null, 42])(
  'rejects invalid dedication %j',
  (dedication) => {
    const src = clone();
    src.event.dedication = dedication;
    expect(() => parseSource(src)).toThrow(/dedication/);
  },
);
