import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CALM } from '../sim/wind';
import { validateCourse, type CourseDefinition } from '../track/course';
import { GENERATOR, compileDraft } from './compile';
import { lapTrack, parseGpx } from './gpx';
import { resample } from './resample';
import { parseSource, type CourseSource } from './source';
import { realToGame } from './mapping';

const dir = '../../courses-src/berkeley-hills/';
const read = (name: string) => readFileSync(new URL(dir + name, import.meta.url), 'utf8');
const source = parseSource(JSON.parse(read('course.json')));
const road = resample(
  lapTrack(parseGpx(read('route.gpx')), 'Berkeley Hills Road Race, one lap').points,
  100,
);
const hashes = { route: 'r', course: 'c' };
const kindOf = Object.fromEntries(source.sections.map((s) => [s.id, s.kind]));
const draft = compileDraft({ source, road, hashes });

describe('the water of the draft', () => {
  it('maps each reservoir’s stretch and shore rows from route metres to game metres, distances as they are', () => {
    expect(draft.water.map((w) => w.id)).toEqual(['san-pablo-reservoir', 'briones-reservoir']);
    for (const [i, lake] of draft.water.entries()) {
      const given = source.water[i]!;
      expect(lake.side).toBe(given.side);
      expect(lake.shore).toHaveLength(given.shore.length);
      lake.shore.forEach(([s, near, far], k) => {
        const [, realNear, realFar] = given.shore[k]!;
        expect([near, far]).toEqual([realNear, realFar]);
        expect(s).toBeGreaterThanOrEqual(lake.from);
        expect(s).toBeLessThanOrEqual(lake.to);
        if (k > 0) expect(s).toBeGreaterThan(lake.shore[k - 1]![0]);
      });
      expect(lake.from).toBe(lake.shore[0]![0]);
      expect(lake.to).toBe(lake.shore.at(-1)![0]);
    }
  });

  it('keeps San Pablo Reservoir along the first sectors, and Briones along Papa Bear and the descent', () => {
    const [san, briones] = draft.water;
    expect(san!.from).toBeLessThan(120);
    expect(san!.to).toBeLessThan(draft.sectors.find((s) => s.name === 'dam-road-descent')!.gameEnd);
    const papa = draft.sectors.find((s) => s.name === 'papa-bear')!;
    const descent = draft.sectors.find((s) => s.name === 'briones-descent')!;
    expect(briones!.from).toBeGreaterThanOrEqual(papa.gameStart - 60);
    expect(briones!.to).toBeLessThanOrEqual(descent.gameEnd);
    expect(draft.water.every((w) => w.to <= draft.lapGameM)).toBe(true);
  });

  it('has none when the course file has none', () => {
    expect(compileDraft({ source: { ...source, water: [] }, road, hashes }).water).toEqual([]);
  });
});

describe('compileDraft on the Berkeley Hills files', () => {
  it('proposes one sector per section, over the whole lap', () => {
    expect(draft.sectors.map((s) => s.name)).toEqual(source.sections.map((s) => s.id));
    expect(draft.sectors[draft.sectors.length - 1]!.realEndM).toBe(road.length_m);
  });

  it('puts the finish at mile 15.6 of the lap, short of the lap line', () => {
    const finish = draft.pieces.find((p) => p.kind === 'finish') as { at: number };
    expect(finish.at).toBeLessThan(draft.lapGameM);
    expect(draft.finish.realM).toBeCloseTo((15.6 / 18.76) * road.length_m, 0);
  });

  it('ends the feed zone at the foot of Papa Bear', () => {
    const feed = draft.pieces.find((p) => p.kind === 'feed') as { end: number };
    const papa = draft.sectors.find((s) => s.name === 'papa-bear')!;
    expect(feed.end).toBe(papa.gameStart);
  });

  it('moves the KOM to Mama Bear, because the finish stands on the top of Papa Bear, and says so', () => {
    const kom = draft.pieces.find((p) => p.kind === 'kom') as { at: number; label: string };
    const mama = draft.sectors.find((s) => s.name === 'mama-bear')!;
    expect(kom.label).toBe('KOM · MAMA BEAR');
    expect(kom.at).toBeCloseTo(mama.gameEnd, -1);
    expect(draft.notes.join('\n')).toMatch(/KOM is on Mama Bear/);
  });

  it('places the climb pad on Papa Bear, where the finish climb leaves no room before the kite', () => {
    const pad = draft.pieces.find((p) => p.kind === 'pad' && p.id === 'pad-climb') as {
      from: number;
      to: number;
    };
    const papa = draft.sectors.find((s) => s.name === 'papa-bear')!;
    expect(pad.from).toBeGreaterThanOrEqual(papa.gameStart);
    expect(pad.to).toBeLessThan(draft.finish.gameM);
    expect(draft.skipped.join('\n')).not.toMatch(/pad-climb/);
  });

  it('counts the Castro Ranch Road turn as a corner, though it measures under 60 degrees', () => {
    const castro = draft.anchors['junction:castro-ranch-road']!;
    const near = draft.corners.filter((c) => Math.abs(c.realM - castro.realM) <= 200);
    expect(near).toHaveLength(1);
    expect(Math.abs(near[0]!.turnDeg)).toBeLessThan(60);
    expect(Math.abs(near[0]!.turnDeg)).toBeGreaterThan(40);
    // The corners at the other two marked junctions were already found, and stay single.
    for (const id of ['alhambra-valley-road', 'bear-creek-road']) {
      const at = draft.anchors[`junction:${id}`]!.realM;
      expect(draft.corners.filter((c) => Math.abs(c.realM - at) <= 200)).toHaveLength(1);
    }
  });

  it('records the sectors a floor lengthened, with the density length', () => {
    expect(draft.lengthened.map((l) => [l.id, l.densityM, l.gameM, l.floor])).toEqual([
      ['mama-bear', 140, 300, 'named climb'],
      ['papa-bear', 190, 500, 'decisive climb'],
      ['baby-bear', 100, 150, 'named kicker'],
    ]);
  });

  it('places two primes on the rolling stretches, 400 m from the feed, KOM and finish', () => {
    const primes = draft.pieces.filter((p) => p.kind === 'prime') as { at: number }[];
    expect(primes).toHaveLength(2);
    const feed = draft.pieces.find((p) => p.kind === 'feed') as { start: number; end: number };
    const kom = draft.pieces.find((p) => p.kind === 'kom') as { at: number };
    for (const p of primes) {
      expect(p.at <= feed.start - 400 || p.at >= feed.end + 400).toBe(true);
      expect(Math.abs(p.at - kom.at)).toBeGreaterThanOrEqual(400);
      expect(Math.abs(p.at - draft.finish.gameM)).toBeGreaterThanOrEqual(400);
      const sector = draft.sectors.find((s) => p.at >= s.gameStart && p.at < s.gameEnd)!;
      expect(['climb', 'descent', 'kicker']).not.toContain(kindOf[sector.name]);
    }
  });

  it('finds the corners on the real road and keeps them in game metres', () => {
    expect(draft.corners.length).toBeGreaterThan(0);
    for (const c of draft.corners) expect(c.gameM).toBeGreaterThanOrEqual(0);
  });

  it('carries the names a person reads on the review sheet', () => {
    expect(draft.sections).toHaveLength(10);
    expect(draft.sections[5]).toMatchObject({ id: 'mama-bear', name: 'Mama Bear', kind: 'climb' });
    expect(draft.climbs.map((c) => c.name)).toEqual([
      'Castro Ranch Road',
      'Mama Bear',
      'Papa Bear',
      'Baby Bear',
    ]);
    expect(draft.landmarks.map((l) => l.name)).toEqual(['Briones Dam', 'Finish banner']);
  });

  it('knows how many metres the organizer miles take along the route', () => {
    expect(draft.metresPerMile).toBeCloseTo(30116 / 18.76, 3);
  });

  it('records the generator and the hashes of its inputs, and names the event', () => {
    expect(draft.generator).toBe(GENERATOR);
    expect(draft.inputs).toEqual({ routeSha256: 'r', courseSha256: 'c' });
    expect(draft.event.promoter).toBe('Berkeley Bicycle Club');
  });

  it('lists what the rules could not place, as text', () => {
    expect(draft.skipped.every((s) => typeof s === 'string')).toBe(true);
  });

  it('gives the same bytes every time', () => {
    expect(JSON.stringify(compileDraft({ source, road, hashes }))).toBe(JSON.stringify(draft));
  });

  it('makes pieces the game would accept on a course', () => {
    const course: CourseDefinition = {
      id: 'winters',
      labels: {
        stage: '',
        blurb: '',
        choice: { name: '', length: '' },
        card: { name: '', facts: '' },
      },
      start: { speed: 12, leaderS: 26, rowGap: 3.4, legs: 1 },
      lesson: { freeUntil: 300, quietUntil: 300 },
      laps: 2,
      winds: [{ wind: CALM, weight: 1 }],
      sectors: draft.sectors,
      pieces: draft.pieces,
    };
    expect(() => validateCourse(course)).not.toThrow();
  });
});

describe('hand overrides', () => {
  const withOverrides = (overrides: CourseSource['overrides']) =>
    compileDraft({ source: { ...source, overrides }, road, hashes });

  it('anchor to a named feature and resolve to game metres last', () => {
    const d = withOverrides([
      {
        op: 'place',
        piece: { kind: 'prime', id: 'prime-dam' },
        anchor: 'landmark:briones-dam',
        offset: 0,
        note: 'n',
      },
    ]);
    const dam = d.anchors['landmark:briones-dam']!;
    expect(d.pieces).toContainEqual({ kind: 'prime', id: 'prime-dam', at: dam.gameM });
  });

  it('fail on an anchor the course does not have', () => {
    expect(() =>
      withOverrides([{ op: 'move', id: 'feed', anchor: 'climb:nowhere:foot', note: 'n' }]),
    ).toThrow(/climb:nowhere:foot/);
  });
});

it('carries an explicit empty promoter article into the draft', () => {
  const event = { ...source.event, promoterArticle: '' as const };
  expect(compileDraft({ source: { ...source, event }, road, hashes }).event).toMatchObject({
    promoterArticle: '',
  });
});

it('carries the optional dedication into the draft event', () => {
  const dedication = 'In honor of our community';
  expect(
    compileDraft({ source: { ...source, event: { ...source.event, dedication } }, road, hashes })
      .event,
  ).toMatchObject({ dedication });
});

describe('fractional precise laps', () => {
  const early = parseSource(
    JSON.parse(readFileSync('courses-src/early-birds/course.json', 'utf8')),
  );
  const earlyRoad = JSON.parse(readFileSync('courses-src/early-birds/out/road.json', 'utf8'));

  it('preserves the lap line and fractional section anchors without rounding past the lap', () => {
    const d = compileDraft({ source: early, road: earlyRoad, hashes });
    expect(d.pieces).toContainEqual({ kind: 'finish', id: 'finish', at: d.geometry!.length });
    expect(Math.abs(d.lapGameM / 1056.8 - 1)).toBeLessThan(0.01);
    expect(d.finish.gameM).toBe(d.lapGameM);
    for (const section of early.sections) {
      expect(d.anchors[`section:${section.id}:end`]!.gameM).toBeCloseTo(
        realToGame(d.sectors, section.to),
        8,
      );
    }
  });

  it('rejects an override that moves the finish past the lap', () => {
    expect(() =>
      compileDraft({
        source: {
          ...early,
          overrides: [{ op: 'move', id: 'finish', anchor: 'finish', offset: 1, note: 'test' }],
        },
        road: earlyRoad,
        hashes,
      }),
    ).toThrow(/finish.*within one lap/);
  });
});
