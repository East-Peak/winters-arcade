import { describe, expect, it } from 'vitest';
import berkeley from '../../courses-src/berkeley-hills/course.json';
import { WINTERS_COURSE } from '../track/courses/winters';
import { KIND_TABLE, MIN_SECTOR_GAME_M, buildSectors, gameToReal, realToGame } from './mapping';
import { parseSource, resolveFacts } from './source';

const facts = resolveFacts(parseSource(berkeley), 30116);
const sectors = buildSectors(facts);
const wintersSector = (name: string) => WINTERS_COURSE.sectors.find((s) => s.name === name)!;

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

  it('shortest sector is the shortest Winters ships', () => {
    expect(MIN_SECTOR_GAME_M).toBe(
      Math.min(...WINTERS_COURSE.sectors.map((s) => s.gameEnd - s.gameStart)),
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
    expect(mama).toMatchObject({ turnScale: 0.5, gradeScale: 3.2, maxGrade: 0.16 });
    const descent = sectors.find((s) => s.name === 'briones-descent')!;
    expect(descent).toMatchObject({ turnScale: 1, maxCurvature: 1 / 70, musicLift: 2 });
  });

  it('gives a short kicker the minimum rather than a few metres', () => {
    const baby = sectors.find((s) => s.name === 'baby-bear')!;
    expect(baby.gameEnd - baby.gameStart).toBe(MIN_SECTOR_GAME_M);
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
