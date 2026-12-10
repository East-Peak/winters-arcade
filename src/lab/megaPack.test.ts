import { describe, expect, it } from 'vitest';
import { megaRace, smokeMegaPack, megaWinner } from './megaPack';
import { fieldStepBench } from './stepBench';

describe('experimental pack workloads', () => {
  it.each([12, 20, 30, 40] as const)(
    'times %i actual riders in straight and dense corners',
    (size) => {
      for (const kind of ['straight', 'dense-corner'] as const) {
        const bench = fieldStepBench(size, kind);
        expect(bench.race.riders).toHaveLength(size);
        expect(bench.curvature === 0).toBe(kind === 'straight');
        expect(bench.step()).toEqual(fieldStepBench(size, kind).step());
      }
    },
  );
  it.each([30, 40] as const)(
    'finishes a %i rider Cats Hill race without invalid or stuck riders',
    (size) => {
      const result = smokeMegaPack(size, 1);
      expect(result.finishTimes).toHaveLength(size);
      expect(result.finishTimes.every(Number.isFinite)).toBe(true);
      expect(result.maxStall).toBeLessThan(10);
      expect(result.maxAiShoulder).toBeLessThan(2);
      expect(result.spread).toBeGreaterThan(0);
      expect(result.spread).toBeLessThan(120);
      expect(result.playerGained).toBeGreaterThan(0);
      console.info(JSON.stringify(result));
    },
    60000,
  );
  it('keeps the default course laps for the smoke', () => {
    expect(megaRace(30).track.course.laps).toBe(3);
  });
});

it('reports the classified winner, including penalties rather than first over the line', () => {
  const { race, track } = megaRace(30);
  const finished = {
    ...race,
    phase: 'finished' as const,
    riders: race.riders.map((r, i) => ({
      ...r,
      finishTime: 100 + i,
      penalty: { ...r.penalty, penaltySeconds: i === 0 ? 10 : 0 },
    })),
  };
  expect(megaWinner(finished, track)).toBe('diesel');
});
