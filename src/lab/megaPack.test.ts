import { describe, expect, it } from 'vitest';
import { megaRace, smokeMegaPack, megaWinner, packWidth } from './megaPack';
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
      // The typical row is 5–8; the mean also includes corner approaches and finish stragglers.
      // The floor was 6 while criterium riders could spread onto the shoulder; held to the
      // tarmac (maxAiShoulder is now zero) the 30-rider median is 5. Owner ruling 2026-12-10.
      const straightWidths = result.widths
        .filter((w) => w.straight > 0)
        .map((w) => w.straight)
        .sort((a, b) => a - b);
      expect(straightWidths[Math.floor(straightWidths.length / 2)]).toBeGreaterThanOrEqual(5);
      expect(straightWidths[Math.floor(straightWidths.length / 2)]).toBeLessThanOrEqual(8);
      expect(result.straightMean).toBeGreaterThan(5);
      const corners = result.widths.filter((w) => w.corner > 0);
      expect(corners.reduce((sum, w) => sum + w.corner, 0) / corners.length).toBeLessThan(
        result.straightMean,
      );
      const late = result.widths.filter((w) => w.time > 60 && w.straight > 0);
      expect(Math.max(...late.map((w) => w.straight))).toBeGreaterThanOrEqual(6);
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

it('measures physical abreast width without counting overlapping or longitudinal files', () => {
  const { race } = megaRace(40);
  const row = race.riders.slice(0, 8).map((r, i) => ({ ...r, s: 100, d: -2.8 + i * 0.8 }));
  expect(packWidth(row)).toBe(8);
  expect(packWidth(row.map((r, i) => ({ ...r, s: 100 + (i % 2) * 3 })))).toBe(4);
  expect(packWidth(row.map((r, i) => ({ ...r, s: 100 + i * 6 })))).toBe(1);
  expect(packWidth(row.map((r) => ({ ...r, d: 0 })))).toBe(1);
});
