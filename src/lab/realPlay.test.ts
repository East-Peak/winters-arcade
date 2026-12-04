import { describe, expect, it } from 'vitest';
import { attackRow, ordinaryRow } from './realPlay';
import { studyWinds } from './moveStudy';

/*
 * B4 review, ruling 27 (measurement only): legal attacks in real play. These are smoke tests of the rows
 * the study prints, on one seed; the numbers themselves are in docs/b4-real-play.md.
 */
const calm = studyWinds()[0]!;
const SLOW = 120_000;

describe('attackRow', () => {
  it(
    'rides a whole race with a legal attack and says what became of it, the same each time',
    () => {
      const a = attackRow(1, 'flats', 'secondWheel', calm);
      expect(attackRow(1, 'flats', 'secondWheel', calm)).toEqual(a);
      expect(a.attacked).toBe(true);
      // second wheel: exactly one rider ahead when it began
      expect(a.rankAtAttack).toBe(2);
      // no top-up: the boosts it held are whatever the roster gave it, not a made-up three
      expect(a.matchesHeld).toBeGreaterThanOrEqual(0);
      expect(a.matchesHeld).toBeLessThanOrEqual(3);
      expect(a.secondsInMove).toBeGreaterThanOrEqual(0);
    },
    SLOW,
  );

  it(
    'a rider with no boosts makes no move: the row says what it held',
    () => {
      const a = attackRow(5, 'flats', 'midBunch', calm);
      expect(a.attacked).toBe(true);
      if (a.matchesHeld === 0) expect(a.formed).toBe(false);
    },
    SLOW,
  );
});

describe('ordinaryRow', () => {
  it(
    'rides an ordinary race with no lab attacker and lists the moves that formed in it',
    () => {
      const r = ordinaryRow(2, 'competent', calm);
      expect(ordinaryRow(2, 'competent', calm)).toEqual(r);
      expect(r.raceSeconds).toBeGreaterThan(100);
      for (const m of r.moves) expect(['caught', 'race', 'away']).toContain(m.end);
      const shown = r.lineSeconds.blocking + r.lineSeconds.chase + r.lineSeconds.hesitating;
      expect(shown).toBeLessThanOrEqual(r.raceSeconds);
    },
    SLOW,
  );
});
