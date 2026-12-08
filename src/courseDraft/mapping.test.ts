import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import berkeley from '../../courses-src/berkeley-hills/course.json';
import { courseDefinition } from '../track/courses';

const wintersCourse = courseDefinition('winters');
import {
  FEED_SECTOR_MIN_GAME_M,
  KIND_TABLE,
  MIN_SECTOR_GAME_M,
  RANK_FLOOR_GAME_M,
  sectorLengths,
  buildSectors,
  gameToReal,
  realToGame,
} from './mapping';
import wintersJson from '../../courses-src/winters/course.json';
import wintersRoad from '../data/course-profile.json';
import { lapTrack, parseGpx } from './gpx';
import { steepestUphill } from './grades';
import { resample } from './resample';
import { parseSource, resolveFacts } from './source';
import type { RoadFile } from './types';

const gpx = readFileSync(
  new URL('../../courses-src/berkeley-hills/route.gpx', import.meta.url),
  'utf8',
);
const road = resample(lapTrack(parseGpx(gpx), 'Berkeley Hills Road Race, one lap').points, 100);

const facts = resolveFacts(parseSource(berkeley), 30116);
const sectors = buildSectors(facts, road);
const wintersSector = (name: string) => wintersCourse.sectors.find((s) => s.name === name)!;

describe('the table by kind', () => {
  it('matches the Winters flats: game metres per real metre, and the scales', () => {
    const flats = ['winters-rd', 'allendale', 'timm', 'pleasants-valley', 'putah-creek'].map(
      wintersSector,
    );
    const density =
      flats.reduce((a, s) => a + (s.gameEnd - s.gameStart), 0) /
      flats.reduce((a, s) => a + (s.realEndM - s.realStartM), 0);
    expect(KIND_TABLE.rolling.density).toBeCloseTo(density, 2);
    expect(KIND_TABLE.rolling).toMatchObject({ turnScale: 1, gradeScale: 1.5, maxGrade: 0.06 });
    expect(KIND_TABLE['false-flat']).toEqual(KIND_TABLE.rolling);
  });

  it('matches the Cantelow climb and descent', () => {
    const climb = wintersSector('climb');
    expect(KIND_TABLE.climb.density).toBeCloseTo(
      (climb.gameEnd - climb.gameStart) / (climb.realEndM - climb.realStartM),
      2,
    );
    for (const key of [
      'turnScale',
      'maxCurvature',
      'gradeScale',
      'maxGrade',
      'musicLift',
    ] as const) {
      expect(KIND_TABLE.climb[key]).toBe(climb[key]);
      expect(KIND_TABLE.descent[key]).toBe(wintersSector('descent')[key]);
    }
    expect(KIND_TABLE.kicker).toEqual(KIND_TABLE.climb);
  });

  it('keeps a descent between the flats and the Cantelow showcase in density', () => {
    const d = wintersSector('descent');
    expect(KIND_TABLE.descent.density).toBeGreaterThan(KIND_TABLE.rolling.density);
    expect(KIND_TABLE.descent.density).toBeLessThan(
      (d.gameEnd - d.gameStart) / (d.realEndM - d.realStartM),
    );
  });

  it('keeps the shortest sector well under the shortest Winters ships, so a kicker can be short', () => {
    expect(MIN_SECTOR_GAME_M).toBeLessThanOrEqual(
      Math.min(...wintersCourse.sectors.map((s) => s.gameEnd - s.gameStart)) / 2,
    );
  });
});

describe('buildSectors', () => {
  it('makes one sector per section, named by it, in order', () => {
    expect(sectors.map((s) => s.name)).toEqual(facts.sections.map((s) => s.id));
  });

  it('runs contiguous in game and real metres from 0 to the end of the lap', () => {
    expect(sectors[0]!.gameStart).toBe(0);
    expect(sectors[0]!.realStartM).toBe(0);
    sectors.slice(1).forEach((s, i) => {
      expect(s.gameStart).toBe(sectors[i]!.gameEnd);
      expect(s.realStartM).toBe(sectors[i]!.realEndM);
    });
    expect(sectors[sectors.length - 1]!.realEndM).toBe(30116);
  });

  it('rounds game lengths to ten metres and never goes under the minimum', () => {
    for (const s of sectors) {
      const len = s.gameEnd - s.gameStart;
      expect(len % 10).toBe(0);
      expect(len).toBeGreaterThanOrEqual(MIN_SECTOR_GAME_M);
    }
  });

  it('takes the scales from the kind of the section', () => {
    const mama = sectors.find((s) => s.name === 'mama-bear')!;
    expect(mama).toMatchObject({ turnScale: 0.5, maxGrade: 0.16 });
    const descent = sectors.find((s) => s.name === 'briones-descent')!;
    expect(descent).toMatchObject({ turnScale: 1, maxCurvature: 1 / 70, musicLift: 2 });
  });

  it('gives a short sector with no rank the minimum rather than a few metres', () => {
    const noRank = { ...facts, climbs: facts.climbs.filter((c) => c.id !== 'baby-bear') };
    const baby = buildSectors(noRank, road).find((s) => s.name === 'baby-bear')!;
    expect(baby.gameEnd - baby.gameStart).toBe(MIN_SECTOR_GAME_M);
  });

  it('gives a climb a floor by rank: decisive 500, named 300, kicker 150', () => {
    expect(RANK_FLOOR_GAME_M).toEqual({ decisive: 500, named: 300, kicker: 150 });
    const len = (name: string) => {
      const s = sectors.find((x) => x.name === name)!;
      return s.gameEnd - s.gameStart;
    };
    expect(len('papa-bear')).toBe(500);
    expect(len('mama-bear')).toBe(300);
    expect(len('baby-bear')).toBe(150);
  });

  it('takes the density length where it is longer than the floor', () => {
    const castro = sectors.find((s) => s.name === 'castro-ranch-road')!;
    expect(castro.gameEnd - castro.gameStart).toBe(450);
  });

  it('lets a hand-set gameLengthM on a climb set the length outright', () => {
    const set = {
      ...facts,
      climbs: facts.climbs.map((c) => (c.id === 'papa-bear' ? { ...c, gameLengthM: 640 } : c)),
    };
    const papa = buildSectors(set, road).find((s) => s.name === 'papa-bear')!;
    expect(papa.gameEnd - papa.gameStart).toBe(640);
    const short = {
      ...facts,
      climbs: facts.climbs.map((c) => (c.id === 'papa-bear' ? { ...c, gameLengthM: 200 } : c)),
    };
    const p2 = buildSectors(short, road).find((s) => s.name === 'papa-bear')!;
    expect(p2.gameEnd - p2.gameStart).toBe(200);
  });

  it('matches a climb to the section it lies in, though their ids differ', () => {
    const lens = sectorLengths(facts);
    // Castro Ranch Road is a named climb, but its density length (450) is over the 300 floor.
    expect(lens.find((l) => l.id === 'castro-ranch-road')).toMatchObject({
      densityM: 450,
      gameM: 450,
    });
    expect(lens.find((l) => l.id === 'castro-ranch-road')!.floor).toBeUndefined();
    expect(lens.find((l) => l.id === 'papa-bear')).toMatchObject({
      densityM: 190,
      gameM: 500,
      floor: 'decisive climb',
    });
    expect(lens.find((l) => l.id === 'baby-bear')).toMatchObject({
      densityM: 100,
      gameM: 150,
      floor: 'named kicker',
    });
    expect(lens.find((l) => l.id === 'san-pablo-dam-road')!.floor).toBeUndefined();
  });

  it('shows no floor on Winters: the Cantelow climb is 800 and the feed 300, as shipped', () => {
    const wf = resolveFacts(parseSource(wintersJson), 40100);
    const ws = buildSectors(wf, wintersRoad);
    const len = (name: string) => {
      const s = ws.find((x) => x.name === name)!;
      return s.gameEnd - s.gameStart;
    };
    expect(len('climb')).toBe(800);
    expect(len('feed')).toBe(300);
    expect(sectorLengths(wf).find((l) => l.id === 'climb')!.floor).toBeUndefined();
  });

  it('sizes sectors of one kind by their real length: Papa Bear over Mama Bear over Baby Bear', () => {
    const len = (name: string) => {
      const s = sectors.find((x) => x.name === name)!;
      return s.gameEnd - s.gameStart;
    };
    expect(len('papa-bear')).toBeGreaterThan(len('mama-bear'));
    expect(len('mama-bear')).toBeGreaterThan(len('baby-bear'));
    // A 417 m kicker is clearly shorter than a 1.6 km climb.
    expect(len('baby-bear')).toBeLessThanOrEqual(len('papa-bear') * 0.6);
    // The long climb takes the game length its density says (0.121 a metre), to the nearest ten.
    expect(len('castro-ranch-road')).toBe(Math.round((3692 * KIND_TABLE.climb.density) / 10) * 10);
  });

  it('no longer sets the short Berkeley climbs to one length', () => {
    const lens = ['mama-bear', 'papa-bear', 'baby-bear'].map((n) => {
      const s = sectors.find((x) => x.name === n)!;
      return s.gameEnd - s.gameStart;
    });
    expect(new Set(lens).size).toBe(3);
  });

  it('gives the sector that ends at the feed zone room for the 300 m feed piece', () => {
    const feedSector = sectors.find((s) => s.realEndM === Math.round(facts.feedM))!;
    expect(feedSector.gameEnd - feedSector.gameStart).toBeGreaterThanOrEqual(
      FEED_SECTOR_MIN_GAME_M,
    );
    const short = buildSectors({ ...facts, feedM: facts.sections[0]!.toM }, road);
    expect(short[0]!.gameEnd - short[0]!.gameStart).toBeGreaterThanOrEqual(FEED_SECTOR_MIN_GAME_M);
  });
});

describe('grade scale by sector', () => {
  const byName = (n: string) => sectors.find((s) => s.name === n)!;
  const realMax = (n: string) => {
    const s = byName(n);
    return steepestUphill(road, s.realStartM, s.realEndM);
  };
  const climbs = ['castro-ranch-road', 'mama-bear', 'papa-bear', 'baby-bear'];

  it('lands every Berkeley climb under the grade cap, none flattened to it', () => {
    for (const n of climbs) {
      const s = byName(n);
      expect(s.gradeScale * realMax(n)).toBeLessThan(s.maxGrade);
    }
  });

  it('keeps the order of steepness between the climbs true to the road', () => {
    const shown = (n: string) => byName(n).gradeScale * realMax(n);
    const byRoad = [...climbs].sort((a, b) => realMax(a) - realMax(b));
    const byGame = [...climbs].sort((a, b) => shown(a) - shown(b));
    expect(byGame).toEqual(byRoad);
    expect(new Set(climbs.map((n) => shown(n).toFixed(3))).size).toBe(climbs.length);
  });

  it('never goes above the table scale, nor below the road itself', () => {
    for (const s of sectors) {
      const row = KIND_TABLE[facts.sections.find((x) => x.id === s.name)!.kind];
      expect(s.gradeScale).toBeLessThanOrEqual(row.gradeScale);
      expect(s.gradeScale).toBeGreaterThanOrEqual(1);
    }
  });

  it('keeps the table scale where the road is gentle enough already', () => {
    const flat: RoadFile = {
      ...road,
      points: road.points.map((p) => ({ ...p, ele: 100 + p.m * 0.01 })),
    };
    for (const s of buildSectors(facts, flat)) {
      const row = KIND_TABLE[facts.sections.find((x) => x.id === s.name)!.kind];
      expect(s.gradeScale).toBe(row.gradeScale);
    }
  });
});

describe('realToGame and gameToReal', () => {
  it('map section edges to section edges', () => {
    for (const s of sectors) {
      expect(realToGame(sectors, s.realStartM)).toBeCloseTo(s.gameStart, 6);
      expect(gameToReal(sectors, s.gameEnd)).toBeCloseTo(s.realEndM, 6);
    }
  });

  it('are straight lines inside a sector, and inverses', () => {
    const s = sectors[2]!;
    const mid = (s.realStartM + s.realEndM) / 2;
    expect(realToGame(sectors, mid)).toBeCloseTo((s.gameStart + s.gameEnd) / 2, 6);
    expect(gameToReal(sectors, realToGame(sectors, 12345))).toBeCloseTo(12345, 6);
  });

  it('clamp to the lap', () => {
    expect(realToGame(sectors, -5)).toBe(0);
    expect(realToGame(sectors, 99999)).toBe(sectors[sectors.length - 1]!.gameEnd);
  });
});
