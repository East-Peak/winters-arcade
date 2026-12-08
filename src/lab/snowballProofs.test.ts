import { writeFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { GAME } from '../game/config';
import { CALM, TUNING, type Wind } from '../sim';
import { occurrences } from '../track/course';
import { courseDefinition } from '../track/courses';
import { playRace, type RaceRecord } from './play';

/**
 * Goal B3, "no snowball": winning the first prime must not make a rider much more likely to win
 * the race. The measurement is paired: the same seed, field and wind, the competent lab rider
 * either sprints for the first prime or ignores it. Each arm rides 100 seeded races (25 seeds in
 * each of calm and the course's three winds). The check is that the sprinter's win rate is no more
 * than 10 points above the non-sprinter's. In both arms the lab rider is put on the front of the bunch at
 * the first prime's bell (`front`: 12 m ahead of the leader, the same placement in both arms), so that it
 * can really win the prime: from its own place it is first across in about 1 race in 10. With SNOWBALL_REPORT set to a path the numbers are also
 * written there as JSON.
 *
 * The control: the same sprinter (on the front at the bell, one boost in hand in both arms) with a
 * prize (the lab sets `GAME.prime.boosts`) against a prize of none, same seeds. Only the prize differs, so
 * the win-rate difference is what the prize is worth; a big enough prize must exceed the 10 points (three
 * did with six riders, 17 points; with twelve it reaches 10 exactly, and five, which fills the rack, is
 * 20), and every first-prime win must pay the prize where the rack has room.
 */
const course = courseDefinition('winters');
const WINDS: readonly { readonly name: string; readonly wind: Wind }[] = [
  { name: 'calm', wind: CALM },
  ...course.winds.map((o, i) => ({ name: `wind ${i + 1}`, wind: o.wind })),
];
const SEEDS_PER_WIND = 25;
const TEN_POINTS = 10;
const SLOW = 600_000;
const report: Record<string, unknown> = {};

const prime = GAME.prime as { boosts: number };
afterEach(() => {
  prime.boosts = 1;
});

interface Arm {
  readonly races: number;
  readonly wins: number;
  /** Races in which the lab rider was first across the first prime. */
  readonly primes: number;
  /** Boosts the primes paid the lab rider, over the whole arm. */
  readonly paid: number;
  /** For each race in which the lab rider won the first prime: the boosts it paid, and the room it had. */
  readonly firstWins: readonly { readonly paid: number; readonly room: number }[];
}

/** One arm: every (wind, seed) pair, the same pairs for every arm. */
function ride(sprint: boolean, over: { prize?: number; startMatches?: number } = {}): Arm {
  prime.boosts = over.prize ?? 1;
  const records: RaceRecord[] = [];
  const firstWins: { paid: number; room: number }[] = [];
  const first = occurrences(course, 'prime')[0]!.occurrence;
  for (const { wind } of WINDS)
    for (let seed = 1; seed <= SEEDS_PER_WIND; seed++)
      records.push(
        playRace({
          seed,
          course: 'winters',
          persona: 'competent',
          wind,
          flags: { prime: sprint ? 'sprint' : 'ignore' },
          front: { atPrimeBell: true },
          ...(over.startMatches !== undefined && { start: { matches: over.startMatches } }),
          onStep: (before, after) => {
            const won = after.events.some(
              (e) => e.type === 'prime' && e.rider === 0 && e.occurrence === first,
            );
            if (!won) return;
            const had = before.riders[0]!.effort.matches;
            firstWins.push({
              paid: after.riders[0]!.effort.matches - had,
              room: TUNING.effort.maxMatches - had,
            });
          },
        }),
      );
  return {
    races: records.length,
    wins: records.filter((r) => r.place === 1).length,
    primes: records.filter((r) => r.primeWinners[0] === 0).length,
    paid: records.reduce((n, r) => n + r.primePaid, 0),
    firstWins,
  };
}

const rate = (a: Arm): number => (100 * a.wins) / a.races;
/** How many points the sprinter's win rate is above the non-sprinter's. */
const lead = (sprinter: Arm, other: Arm): number => rate(sprinter) - rate(other);

describe('no snowball: the first prime does not decide the race', () => {
  it(
    'a rider who sprints for it wins the race no more than 10 points more often than one who ignores it',
    () => {
      const sprints = ride(true);
      const ignores = ride(false);
      report.paired = { sprints, ignores, points: lead(sprints, ignores) };
      expect(sprints.races).toBeGreaterThanOrEqual(40);
      expect(sprints.races).toBe(ignores.races);
      expect(lead(sprints, ignores)).toBeLessThanOrEqual(TEN_POINTS);
    },
    SLOW,
  );

  it(
    'the scenario has teeth: on the front at the bell, the sprinter wins the first prime in most races',
    () => {
      const sprints = ride(true);
      report.premise = { sprints, primeRate: sprints.primes / sprints.races };
      expect(sprints.primes / sprints.races).toBeGreaterThan(0.5);
    },
    SLOW,
  );

  it(
    'with the prize on, the sprinter wins no more than 10 points more often than with it off',
    () => {
      const on = ride(true);
      const off = ride(true, { prize: 0 });
      report.prizeOnOff = { on, off, points: lead(on, off) };
      expect(lead(on, off)).toBeLessThanOrEqual(TEN_POINTS);
    },
    SLOW,
  );

  // The paired control the review asked for: the same sprinting rider (on the front at the bell, one
  // boost in hand in both arms), a prize of three against a prize of none, the same seeds. Only the
  // prize differs, so the difference in win rate is what the prize is worth.
  let paired: { three: Arm; zero: Arm } | undefined;
  const threeVsZero = (): { three: Arm; zero: Arm } => {
    if (!paired) {
      const three = ride(true, { prize: 3, startMatches: 1 });
      const zero = ride(true, { prize: 0, startMatches: 1 });
      report.threeVsZero = {
        three: { ...three, firstWins: three.firstWins.length },
        zero: { ...zero, firstWins: zero.firstWins.length },
        points: lead(three, zero),
      };
      paired = { three, zero };
    }
    return paired;
  };

  it(
    'control: every first-prime win pays three boosts where the rack has room, counted per win',
    () => {
      const { three, zero } = threeVsZero();
      expect(three.firstWins.length).toBeGreaterThan(40);
      for (const [n, win] of three.firstWins.entries()) {
        expect(win.paid, `first-prime win ${n}`).toBe(Math.min(3, win.room));
      }
      expect(three.firstWins.filter((w) => w.paid === 3).length).toBeGreaterThan(40);
      // And the prize of none pays nothing, every time.
      expect(zero.firstWins.every((w) => w.paid <= 0)).toBe(true);
    },
    SLOW,
  );

  it(
    'recorded measurement: a prize of three boosts against none is worth exactly 10 points (35 wins of 100 against 25), no margin over the check',
    () => {
      const { three, zero } = threeVsZero();
      // Measured 2026-11-27 with six riders: 51 wins of 100 against 34 of 100, 17 points, so it broke the
      // check. With twelve riders a prize wins a smaller share of the race: 35 against 25. This is a record, not
      // a control: it has no margin, so it cannot show the gate can fail; the five-boost control below does.
      expect(lead(three, zero)).toBeCloseTo(TEN_POINTS, 6);
    },
    SLOW,
  );

  it(
    'control: a prize of five boosts against none breaks the 10-point check, so the gate can fail',
    () => {
      const { zero } = threeVsZero();
      // The rack holds five and the rider starts with one, so five pays four: 45 wins of 100 against 25.
      const five = ride(true, { prize: 5, startMatches: 1 });
      report.fiveVsZero = { wins: five.wins, against: zero.wins, points: lead(five, zero) };
      expect(lead(five, zero)).toBeGreaterThan(TEN_POINTS);
    },
    SLOW,
  );

  it('reports the numbers', () => {
    const path = process.env.SNOWBALL_REPORT;
    if (path) writeFileSync(path, JSON.stringify(report, null, 2));
    expect(Object.keys(report)).toEqual(
      expect.arrayContaining(['paired', 'premise', 'prizeOnOff', 'threeVsZero']),
    );
  });
});
