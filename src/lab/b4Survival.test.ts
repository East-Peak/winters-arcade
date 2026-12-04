import { describe, expect, it } from 'vitest';
import { FRESH } from './b4Proofs';
import { rideMove, studyWinds, type MoveRow } from './moveStudy';
import type { Willingness } from './tacticsCount';

/**
 * B4 proofs 1 and 4 (numbers for both seed sets in docs/b4-proofs.md; this file runs the fresh seeds,
 * 41 to 80, against bounds that were pinned on 1 to 40).
 *
 * 1. A move can live and can die: the lone three-boost move, made by the lab at the taper and past the
 *    KOM, stays away to the line in 10% to 70% of races over the four winds. The flats are reported only
 *    (an attack in the first kilometer should fail). Control: with nobody willing, the taper's survival
 *    is above the band.
 * 4. The bunch can hesitate: after the move forms, in some races nobody chases or bridges for 5 s, and in
 *    most the work starts inside 15 s. Controls: with nobody willing the work never starts inside 15 s.
 */
const SLOW = 900_000;
const WINDS = studyWinds();
const BAND = [0.1, 0.7] as const;
/** Pinned on seeds 1 to 40: no work for 5 s in 9% of races (2 to 17% by place), work inside 15 s in 97%. */
const NO_WORK_IN_5_MIN = 0.04;
const WORK_IN_15_MIN = 0.9;

const rows = (place: 'flats' | 'taper' | 'pastKom', willing: Willingness): MoveRow[] =>
  WINDS.flatMap((wind) => FRESH.map((seed) => rideMove(seed, place, wind, false, willing)));
const share = (rs: readonly MoveRow[], pick: (r: MoveRow) => boolean): number =>
  rs.filter(pick).length / rs.length;
const away = (r: MoveRow): boolean => r.outcome === 'away';

describe('a move can live and can die', () => {
  const taper = rows('taper', 'set');
  const past = rows('pastKom', 'set');

  it(
    'at the taper it stays away in 10% to 70% of races over the four winds',
    () => {
      const s = share(taper, away);
      expect(
        s,
        `taper ${JSON.stringify(WINDS.map((w) => [w.name, taper.filter((r) => r.wind === w.name && away(r)).length]))}`,
      ).toBeGreaterThanOrEqual(BAND[0]);
      expect(s).toBeLessThanOrEqual(BAND[1]);
    },
    SLOW,
  );

  it(
    'past the KOM it does too',
    () => {
      const s = share(past, away);
      expect(s).toBeGreaterThanOrEqual(BAND[0]);
      expect(s).toBeLessThanOrEqual(BAND[1]);
    },
    SLOW,
  );

  it(
    'control: with nobody willing to work the taper’s survival is above the band (so the gate can fail)',
    () => {
      const nobody = rows('taper', 'zero');
      expect(share(nobody, away)).toBeGreaterThan(BAND[1]);
    },
    SLOW,
  );

  describe('4. the bunch can hesitate, and then goes to work', () => {
    const formed = [...taper, ...past].filter((r) => r.formedAfter !== null);

    it('in some races nobody chases or bridges for 5 s after the move forms', () => {
      expect(formed.length).toBeGreaterThan(300);
      const hesitated = share(formed, (r) => r.workAfter === null || r.workAfter > 5);
      expect(hesitated).toBeGreaterThanOrEqual(NO_WORK_IN_5_MIN);
    });

    it('and in most the work starts inside 15 s', () => {
      expect(
        share(formed, (r) => r.workAfter !== null && r.workAfter <= 15),
      ).toBeGreaterThanOrEqual(WORK_IN_15_MIN);
    });

    it(
      'control: with nobody willing the work never starts, so the 15 s gate fails',
      () => {
        const nobody = rows('taper', 'zero').filter((r) => r.formedAfter !== null);
        expect(share(nobody, (r) => r.workAfter !== null && r.workAfter <= 15)).toBeLessThan(
          WORK_IN_15_MIN,
        );
      },
      SLOW,
    );
  });
});
