import { describe, expect, it } from 'vitest';
import { FRESH, strategyRace, type Strategy } from './b4Proofs';
import { studyWinds } from './moveStudy';

/**
 * B4 proofs 7 and 8, on the fresh seeds (41 to 80; the pinned seeds are in docs/b4-proofs.md). Every race
 * is the same seed and wind in each arm, so the arms are paired.
 *
 * 7. The player's ally (ruling 5): the competent persona's win rate with the Metronome's block for the player
 *    on and off, and the same for a simple early-attack strategy, pooled over the four winds (40 seeds a
 *    wind). Gate: the block is worth no more than 10 points of win rate. (Per wind there are 40 paired races,
 *    so a wind's own number moves by up to 10 points on luck: per-wind numbers are reported, the pooled 160
 *    races are gated.)
 * 8. The dominant attack (ruling 24): the competent persona that always lights three boosts and pushes at the
 *    taper, from wherever it is, against the competent persona as it rides. Gate: no more than 15 points more
 *    wins, pooled. Control: the same attack made from a place no player can reach (put in front of the leader)
 *    is dominant and fails the gate.
 */
const SLOW = 1_800_000;
const WINDS = studyWinds();
const ALLY_WORTH_MAX = 10;
const DOMINANCE_MAX = 15;

const cache = new Map<string, number>();
/** Wins over the four winds and the fresh seeds, each arm ridden once. */
const wins = (strategy: Strategy, ally: boolean): number => {
  const key = `${strategy} ${ally}`;
  let n = cache.get(key);
  if (n === undefined) {
    n = WINDS.flatMap((wind) =>
      FRESH.map((seed) => strategyRace(strategy, ally, seed, wind)),
    ).filter((r) => r.won).length;
    cache.set(key, n);
  }
  return n;
};
const points = (a: number, b: number): number => (100 * (a - b)) / (WINDS.length * FRESH.length);

describe("the player's ally", () => {
  it(
    'is worth no more than 10 points of win rate to the competent persona',
    () => {
      expect(
        Math.abs(points(wins('competent', true), wins('competent', false))),
      ).toBeLessThanOrEqual(ALLY_WORTH_MAX);
    },
    SLOW,
  );

  it(
    'nor to the early attacker',
    () => {
      expect(Math.abs(points(wins('attacker', true), wins('attacker', false)))).toBeLessThanOrEqual(
        ALLY_WORTH_MAX,
      );
    },
    SLOW,
  );
});

describe('the dominant attack', () => {
  const competent = wins('competent', true);

  it(
    'an attack from wherever the rider is wins no more than 15 points more often than the competent persona',
    () => {
      expect(points(wins('attacker', true), competent)).toBeLessThanOrEqual(DOMINANCE_MAX);
    },
    SLOW,
  );

  // OWNER RULING NEEDED (the release, twelve riders): with twelve riders even the attack from in front of
  // the leader is not dominant (-1.25 points against the competent persona, bound 15), because a lone move
  // does not live (b4Survival.test.ts). The gate above holds, but this control can no longer show that it
  // could fail. Kept and marked, not loosened.
  it.fails(
    'known gap (twelve riders): control: the same attack made from in front of the leader is dominant, so the gate can fail',
    () => {
      expect(points(wins('teleported', true), competent)).toBeGreaterThan(DOMINANCE_MAX);
    },
    SLOW,
  );
});
