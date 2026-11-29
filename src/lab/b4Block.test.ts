import { describe, expect, it } from 'vitest';
import { summarizeWorth, worthRow, type WorthRow } from './blockWorth';
import { FRESH } from './b4Proofs';
import { studyWinds } from './moveStudy';

/**
 * B4 proof 2: blocking matters. Pairs from one state (the lone move at the taper and past the KOM, as in
 * docs/b4-block-worth.md): the move's gap 30 s on with the Metronome blocking for the player's move, less
 * its gap with the ally simply riding. Pinned on seeds 1 to 40 (the margin there was +0.79 s, se 0.10);
 * this file runs the fresh seeds, 41 to 80, against the bound. Control: position without easing shows no
 * margin (it is a control that must fail the gate).
 */
const SLOW = 900_000;
/** Under the +0.66 s measured over all places (and the +0.79 s at these two) on the pinned seeds. */
const BLOCK_MARGIN_MIN = 0.5;
/** The control takes the front and the lane but never eases: it should add next to nothing. */
const POSITION_MARGIN_MAX = 0.25;

const pairs: WorthRow[] = studyWinds().flatMap((wind) =>
  (['taper', 'pastKom'] as const).flatMap((place) =>
    FRESH.flatMap((seed) => {
      const row = worthRow(seed, place, wind);
      return row ? [row] : [];
    }),
  ),
);

describe('blocking matters', () => {
  it(
    'a move forms in nearly every race, so the pairs are many',
    () => {
      expect(pairs.length).toBeGreaterThan(280);
    },
    SLOW,
  );

  it(
    'the block adds more than half a second to the move’s gap after 30 s',
    () => {
      const worth = summarizeWorth(pairs);
      expect(worth.margin.block).toBeGreaterThanOrEqual(BLOCK_MARGIN_MIN);
      // and not by luck: the margin is several standard errors from nothing
      expect(worth.margin.block / worth.standardError).toBeGreaterThan(3);
    },
    SLOW,
  );

  it(
    'control: position without easing adds nothing, so the same gate would fail it',
    () => {
      const worth = summarizeWorth(pairs);
      expect(worth.margin.position).toBeLessThan(POSITION_MARGIN_MAX);
      expect(worth.margin.position).toBeLessThan(BLOCK_MARGIN_MIN);
    },
    SLOW,
  );
});
