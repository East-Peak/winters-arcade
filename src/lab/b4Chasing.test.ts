import { describe, expect, it } from 'vitest';
import { DEFAULT_FIELD } from '../game/field';
import { chaseCost, FRESH, type ChaseCost } from './b4Proofs';
import { studyWinds } from './moveStudy';

/**
 * B4 proof 3 (ruling 8): chasing costs. From one state at the step a rider is first sent to chase (the lone
 * move at the taper), the rider who works and the same rider sitting in ride on to the end of the working
 * rider's pull (about 8 s, not 30: full Legs last about 13 s of pushing). Legs straight after the pull are
 * lower for the one who worked, and from those Legs it has fewer seconds of push left on the same flat road.
 * Whole-race placing is reported in docs/b4-proofs.md and never gated. Pinned on seeds 1 to 40 (154 pairs: Legs
 * lower in all, by 0.56; push left shorter in all, by 7.4 s); this file runs the fresh seeds 41 to 80.
 */
const SLOW = 900_000;
const SHARE_MIN = 0.95;
const LEGS_MEAN_MIN = 0.3;
const PUSH_MEAN_MIN = 3;

const results: ChaseCost[] = studyWinds().flatMap((wind) =>
  FRESH.flatMap((seed) => {
    const r = chaseCost(seed, wind);
    return r ? [r] : [];
  }),
);
const mean = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;

describe('chasing costs', () => {
  it(
    'has pairs: a rider is sent to chase in nearly every race',
    () => {
      expect(results.length).toBeGreaterThan(140);
    },
    SLOW,
  );

  it(
    'Legs straight after a pull are lower than the paired rider who sat in',
    () => {
      const lower = results.filter((r) => r.legs.work < r.legs.sit).length / results.length;
      expect(lower).toBeGreaterThanOrEqual(SHARE_MIN);
      expect(mean(results.map((r) => r.legs.sit - r.legs.work))).toBeGreaterThanOrEqual(
        LEGS_MEAN_MIN,
      );
    },
    SLOW,
  );

  it(
    'and from that place it has fewer seconds of push left',
    () => {
      const fewer = results.filter((r) => r.pushLeft.work < r.pushLeft.sit).length / results.length;
      expect(fewer).toBeGreaterThanOrEqual(SHARE_MIN);
      expect(mean(results.map((r) => r.pushLeft.sit - r.pushLeft.work))).toBeGreaterThanOrEqual(
        PUSH_MEAN_MIN,
      );
    },
    SLOW,
  );

  it(
    'the pull is seconds long, not thirty',
    () => {
      expect(mean(results.map((r) => r.pull))).toBeLessThan(15);
    },
    SLOW,
  );

  it(
    'control: comparing the sitter with himself shows no cost, so the gates would fail',
    () => {
      const none = results.filter((r) => r.legs.sit < r.legs.sit).length / results.length;
      expect(none).toBeLessThan(SHARE_MIN);
      expect(mean(results.map((r) => r.legs.sit - r.legs.sit))).toBeLessThan(LEGS_MEAN_MIN);
    },
    SLOW,
  );

  it(
    'reports whole-race placing for the record (never a gate): both are real places',
    () => {
      for (const r of results) {
        // A place is within the field: twelve riders now (it was six).
        expect(r.place.work).toBeGreaterThanOrEqual(1);
        expect(r.place.work).toBeLessThanOrEqual(DEFAULT_FIELD);
        expect(r.place.sit).toBeGreaterThanOrEqual(1);
        expect(r.place.sit).toBeLessThanOrEqual(DEFAULT_FIELD);
      }
    },
    SLOW,
  );
});
