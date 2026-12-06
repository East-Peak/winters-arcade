import { afterEach, describe, expect, it } from 'vitest';
import { TUNING } from '../sim';
import { loadTrack, firstOccurrence, type Track } from '../track';
import { freezeCourse, type SetPiece } from '../track/course';
import { loopTrack } from '../test/loopCourse';
import { GAME } from './config';
import { createRace, stepRace } from './race';
import { rosterFor, ROSTER } from './roster';
import { scene } from './testScene';
import type { Race, RaceEvent } from './types';

/*
 * Primes (spec B3, item 3 and ruling 7): the first rider across the line gets one boost, capped at
 * the carry limit, and nobody else gets anything. Per showing, reset on Restart, never for a rider
 * who is finished or disqualified, decided on positions after collisions, a tie to the lower index.
 */

const full = loadTrack('winters');
// A straight road: where a rider rides across it then makes no difference to how far it gets.
const track: Track = { ...full, samples: full.samples.map((s) => ({ ...s, curvature: 0 })) };
const PRIME = firstOccurrence(track.course, 'prime');
const LINE = PRIME.at;
const MAX = TUNING.effort.maxMatches;
const still = { steer: 0, action: false };
const twin = { strength: 1, drafts: false, takesBottle: false, attacksAt: [] };
const BACK = { s: 5, d: 1.8 };

const step = (race: Race): Race => stepRace(race, still, track);
const primeEvents = (race: Race) => race.events.filter((e) => e.type === 'prime');

afterEach(() => {
  (GAME.prime as { boosts: number }).boosts = 1;
});

describe('a prime', () => {
  it('goes to the first rider across the line, with one boost, and to no one else', () => {
    const race = scene(
      [
        BACK,
        { s: LINE - 0.1, d: 1.0, v: 20, matches: 2, profile: twin },
        { s: LINE - 1, d: 3.0, v: 20, matches: 2, profile: twin },
      ],
      [],
      track,
    );
    const after = step(race);
    expect(primeEvents(after)).toEqual([
      { type: 'prime', rider: 1, boost: true, occurrence: 'prime-flats#0' },
    ]);
    expect(after.riders[1]?.effort.matches).toBe(3);
    expect(after.riders[2]?.effort.matches).toBe(2);
    expect(after.riders[0]?.effort.matches).toBe(race.riders[0]?.effort.matches);
    expect(after.primesWon).toEqual([{ occurrence: 'prime-flats#0', rider: 1 }]);
  });

  it('is won once: the second rider across gets nothing', () => {
    let race = scene(
      [
        BACK,
        { s: LINE - 0.1, d: 1.0, v: 20, matches: 2, profile: twin },
        { s: LINE - 3, d: 3.0, v: 20, matches: 2, profile: twin },
      ],
      [],
      track,
    );
    for (let i = 0; i < 30; i++) race = step(race);
    expect(race.riders[2]?.s).toBeGreaterThan(LINE);
    expect(race.riders[1]?.effort.matches).toBe(3);
    expect(race.riders[2]?.effort.matches).toBe(2);
    expect(race.primesWon).toHaveLength(1);
  });

  it('names a rider with a full rack, who is paid nothing', () => {
    const race = scene(
      [BACK, { s: LINE - 0.1, d: 1.0, v: 20, matches: MAX, profile: twin }],
      [],
      track,
    );
    const after = step(race);
    expect(primeEvents(after)).toEqual([
      { type: 'prime', rider: 1, boost: false, occurrence: 'prime-flats#0' },
    ]);
    expect(after.riders[1]?.effort.matches).toBe(MAX);
  });

  it('pays the prize in boosts, up to the carry limit (a number the lab can set)', () => {
    (GAME.prime as { boosts: number }).boosts = 3;
    const pay = (matches: number) =>
      step(scene([BACK, { s: LINE - 0.1, d: 1.0, v: 20, matches, profile: twin }], [], track))
        .riders[1]?.effort.matches;
    expect(pay(1)).toBe(4);
    expect(pay(4)).toBe(MAX);
  });

  it('cannot be won by a rider who has finished', () => {
    const race = scene(
      [
        BACK,
        { s: LINE - 0.1, d: 1.0, v: 20, matches: 2, profile: twin },
        { s: LINE - 1, d: 3.0, v: 20, matches: 2, profile: twin },
      ],
      [],
      track,
    );
    const done = {
      ...race,
      riders: race.riders.map((r, i) => (i === 1 ? { ...r, finishTime: 1 } : r)),
    };
    const after = step(done);
    expect(after.riders[1]?.effort.matches).toBe(2);
    expect(after.primesWon).toEqual([]);
    // The next rider over takes it.
    let next = after;
    for (let i = 0; i < 10; i++) next = step(next);
    expect(next.primesWon).toEqual([{ occurrence: 'prime-flats#0', rider: 2 }]);
  });

  it('cannot be won by a rider who is disqualified', () => {
    const race = scene(
      [BACK, { s: LINE - 0.1, d: 1.0, v: 20, matches: 2, profile: twin }],
      [],
      track,
    );
    const out = {
      ...race,
      riders: race.riders.map((r, i) =>
        i === 1 ? { ...r, penalty: { ...r.penalty, disqualified: true } } : r,
      ),
    };
    const after = step(out);
    expect(after.riders[1]?.s).toBeGreaterThan(LINE);
    expect(after.riders[1]?.effort.matches).toBe(2);
    expect(after.primesWon).toEqual([]);
  });

  it('is judged on positions after collisions: a rider held behind a wheel has not crossed', () => {
    // The wheel ahead is over the line already, and cannot win it (it has finished). The follower
    // would cross this step if it were free; it is held a bump length behind the wheel instead.
    const race = scene(
      [
        BACK,
        { s: LINE + 1, d: 1.8, v: 20, matches: 2, profile: twin },
        { s: LINE - 0.1, d: 1.8, v: 20, matches: 2, profile: twin },
      ],
      [],
      track,
    );
    const done = {
      ...race,
      riders: race.riders.map((r, i) => (i === 1 ? { ...r, finishTime: 1 } : r)),
    };
    const after = step(done);
    expect(after.riders[2]?.s).toBeLessThan(LINE);
    expect(after.primesWon).toEqual([]);
    expect(after.riders[2]?.effort.matches).toBe(2);
  });

  it('is announced once, when the leading rider is 300 m from the line', () => {
    const lead = LINE - GAME.prime.announce;
    let race = scene(
      [
        BACK,
        { s: lead - 0.1, d: 1.0, v: 20, profile: twin },
        { s: lead - 40, d: 3.0, v: 20, profile: twin },
      ],
      [],
      track,
    );
    const heard: RaceEvent[] = [];
    for (let i = 0; i < 40; i++) {
      race = step(race);
      heard.push(...race.events.filter((e) => e.type === 'primeAhead'));
    }
    expect(heard).toEqual([{ type: 'primeAhead', occurrence: 'prime-flats#0' }]);
    expect(GAME.prime.announce).toBe(300);
  });

  it('is announced by the leader, not by whoever is behind', () => {
    const lead = LINE - GAME.prime.announce;
    const race = scene(
      [
        BACK,
        { s: lead + 50, d: 1.0, v: 20, profile: twin },
        { s: lead - 0.1, d: 3.0, v: 20, profile: twin },
      ],
      [],
      track,
    );
    expect(step(race).events.filter((e) => e.type === 'primeAhead')).toEqual([]);
  });

  it('comes back for a fresh race: a new race has won nothing', () => {
    const won = step(
      scene([BACK, { s: LINE - 0.1, d: 1.0, v: 20, matches: 2, profile: twin }], [], track),
    );
    expect(won.primesWon).toHaveLength(1);
    expect(createRace(track, rosterFor(track.course, ROSTER)).primesWon).toEqual([]);
  });
});

describe('a prime on a course with laps', () => {
  const base = loopTrack(2);
  const pieces: SetPiece[] = [...base.course.pieces, { kind: 'prime', id: 'prime-a', at: 100 }];
  const loop: Track = { ...base, course: freezeCourse({ ...base.course, pieces }) };

  it('is awarded once a lap, each showing under its own name', () => {
    const at = (s: number, matches: number): Race => {
      const race = createRace(loop, rosterFor(loop.course, ROSTER));
      return {
        ...race,
        riders: race.riders.map((r, i) =>
          i === 1
            ? { ...r, s, d: 1.0, v: 20, effort: { ...r.effort, matches } }
            : { ...r, s: 5 + i, v: 5 },
        ),
      };
    };
    const first = stepRace(at(99.9, 2), still, loop);
    expect(first.primesWon).toEqual([{ occurrence: 'prime-a#0', rider: 1 }]);
    // The rider's own rack is back at 2 for the second lap: the line at 500 is a new showing.
    const second = stepRace({ ...at(499.9, 2), primesWon: first.primesWon }, still, loop);
    expect(second.primesWon).toEqual([
      { occurrence: 'prime-a#0', rider: 1 },
      { occurrence: 'prime-a#1', rider: 1 },
    ]);
  });
});

describe('the order of events in one step', () => {
  // A kom at 120, a prime on the same line, and a second prime whose announcement (100 m out) is
  // at 120 too; the kite and finish stand at 300 and 390 on the last lap, so use the finish line.
  const base = loopTrack(2);
  const pieces: SetPiece[] = [
    ...base.course.pieces,
    { kind: 'prime', id: 'prime-b', at: 120 },
    { kind: 'prime', id: 'prime-c', at: 220 },
    { kind: 'prime', id: 'prime-d', at: 390 },
  ];
  const loop: Track = { ...base, course: freezeCourse({ ...base.course, pieces }) };

  it('is: kom, then primeAhead, then prime, then finish', () => {
    (GAME.prime as { announce: number }).announce = 100;
    try {
      const place = (s: number): Race => {
        const race = createRace(loop, rosterFor(loop.course, ROSTER));
        return {
          ...race,
          riders: race.riders.map((r, i) =>
            i === 1 ? { ...r, s, d: 1.0, v: 20 } : { ...r, s: 5 + i, v: 5 },
          ),
        };
      };
      const wanted = new Set(['kom', 'primeAhead', 'prime', 'finish']);
      const types = (race: Race) => race.events.map((e) => e.type).filter((t) => wanted.has(t));
      const early = stepRace(place(119.9), still, loop);
      expect(types(early)).toEqual(['kom', 'primeAhead', 'prime']);
      // On the last lap the line, and the prime on it, come in the same step.
      const last = stepRace(place(789.9), still, loop);
      expect(types(last)).toEqual(['prime', 'finish']);
    } finally {
      (GAME.prime as { announce: number }).announce = 300;
    }
  });
});
