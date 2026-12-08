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

/*
 * ACCEPTED 2026-12-08 (the release, twelve riders). Three claims below stopped being true with the bigger
 * field, and look like a game problem, not a changed fact: the lone move no longer lives. Each is PINNED at
 * the number measured on the fresh seeds (4 winds x 40) with the bound that fails if it gets worse, and with
 * the bound that fails if it recovers into the ruled band (then restore the plain claim). Stuart
 * deferred the call on 2026-12-08: the release ships as measured (a lone move rarely working is acceptable),
 * and a number that lets a move live belongs to the field retune; these become the plain tests again then.
 * The controls below still hold.
 */
const rows = (place: 'flats' | 'taper' | 'pastKom', willing: Willingness): MoveRow[] =>
  WINDS.flatMap((wind) => FRESH.map((seed) => rideMove(seed, place, wind, false, willing)));
const share = (rs: readonly MoveRow[], pick: (r: MoveRow) => boolean): number =>
  rs.filter(pick).length / rs.length;
const away = (r: MoveRow): boolean => r.outcome === 'away';

describe('a move can live and can die', () => {
  const taper = rows('taper', 'set');
  const past = rows('pastKom', 'set');

  it(
    'ACCEPTED 2026-12-08: the three-boost move at the taper stays away in 0 of 160 races (ruling band 10 to 70 %); pinned so a change is seen',
    () => {
      expect(taper).toHaveLength(WINDS.length * FRESH.length);
      const kept = taper.filter(away).length;
      const byWind = JSON.stringify(
        WINDS.map((w) => [w.name, taper.filter((r) => r.wind === w.name && away(r)).length]),
      );
      // It cannot get worse than none; any move that stays away is a recovery, and 16 of 160 is the band.
      expect(kept, byWind).toBeLessThanOrEqual(0);
      expect(kept / taper.length).toBeLessThan(BAND[0]);
    },
    SLOW,
  );

  it(
    'ACCEPTED 2026-12-08: the three-boost move past the KOM stays away in 12 of 160 races, 7.5 % (ruling band 10 to 70 %); pinned so a change is seen',
    () => {
      expect(past).toHaveLength(WINDS.length * FRESH.length);
      const kept = past.filter(away).length;
      expect(kept, 'worse than measured').toBeGreaterThanOrEqual(12);
      expect(kept / past.length, 'into the band: restore the plain claim').toBeLessThan(BAND[0]);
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

    it('ACCEPTED 2026-12-08: nobody chases or bridges for 5 s after the move forms in 9 of 320 races, 2.8 % (ruling: at least 4 %); pinned so a change is seen', () => {
      expect(formed.length).toBeGreaterThan(300);
      const hesitated = formed.filter((r) => r.workAfter === null || r.workAfter > 5).length;
      expect(hesitated, 'worse than measured').toBeGreaterThanOrEqual(9);
      expect(hesitated / formed.length, 'into the ruling: restore the plain claim').toBeLessThan(
        NO_WORK_IN_5_MIN,
      );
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
