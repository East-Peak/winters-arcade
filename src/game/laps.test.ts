import { describe, expect, it } from 'vitest';
import { loopCourse, loopTrack } from '../track/loopCourse';
import { sampleAt, type Track } from '../track';
import { clamp, holdLaneSteer } from './dynamics';
import { createRace, results, settleRace, settleSeconds, stepRace } from './race';
import { raceReadout } from './readout';
import { raceSituation, roadAhead } from './situation';
import { ROSTER } from './roster';
import type { Control, Race, RaceEvent, Rider } from './types';

/*
 * The synthetic two-lap loop (src/track/loopCourse.ts) has two feed zones and two KOMs on every
 * lap, a kite and a finish on the last lap only. These ride it end to end with the real rules.
 */

const track = loopTrack(2);
const LAP = 400;
const FINISH = 790;

/** The player holds a lane (legal side, on the soigneurs' side for a bottle at 2.5). */
function lane(target: number) {
  return (race: Race, t: Track = track): Control => {
    const me = race.riders[0] as Rider;
    const { curvature } = sampleAt(t, me.s);
    return {
      steer: clamp((target - me.d) * 2 + holdLaneSteer(me.v, curvature), -1, 1),
      action: false,
    };
  };
}

interface Ride {
  readonly race: Race;
  readonly frames: { before: Race; after: Race }[];
  readonly events: { step: number; event: RaceEvent }[];
}

function ride(policy: (race: Race) => Control, t: Track = track): Ride {
  let race = createRace(ROSTER, t.course);
  const frames: Ride['frames'] = [];
  const events: Ride['events'] = [];
  for (let step = 1; race.phase === 'racing' && step < 400 * 60; step++) {
    const before = race;
    race = stepRace(race, policy(race), t);
    frames.push({ before, after: race });
    for (const event of race.events) events.push({ step, event });
  }
  return { race, frames, events };
}

const of = <T extends RaceEvent['type']>(events: Ride['events'], type: T) =>
  events.map((e) => e.event).filter((e): e is Extract<RaceEvent, { type: T }> => e.type === type);

describe('a two-lap race on the loop', () => {
  const taker = ride(lane(2.5));

  it('is ridden to the line, by the player too', () => {
    expect(taker.race.phase).toBe('finished');
    expect(taker.race.riders[0]?.finishTime).not.toBeNull();
    expect(taker.race.riders[0]?.s).toBeGreaterThan(FINISH);
  });

  it('hands a bottle at each of the four feed zones, each under its own name', () => {
    const grabs = of(taker.events, 'grab').filter((g) => g.rider === 0);
    expect(grabs.map((g) => g.occurrence)).toEqual([
      'feed-a#0',
      'feed-b#0',
      'feed-a#1',
      'feed-b#1',
    ]);
    expect(taker.race.riders[0]?.bottlesTaken).toEqual([
      'feed-a#0',
      'feed-b#0',
      'feed-a#1',
      'feed-b#1',
    ]);
    expect(of(taker.events, 'missedBottle')).toEqual([]);
    // The first zone is announced 100 m before its hand-up, which is before the rolling start.
    expect(of(taker.events, 'feedAhead').map((e) => e.occurrence)).toEqual([
      'feed-b#0',
      'feed-a#1',
      'feed-b#1',
    ]);
  });

  it('awards each of the four KOMs once, and none twice', () => {
    const koms = of(taker.events, 'kom');
    expect(koms.map((k) => k.occurrence)).toEqual(['kom-a#0', 'kom-b#0', 'kom-a#1', 'kom-b#1']);
    expect(new Set(koms.map((k) => k.occurrence)).size).toBe(4);
    expect(taker.race.komsTaken).toEqual(['kom-a#0', 'kom-b#0', 'kom-a#1', 'kom-b#1']);
  });

  it('says one km to go once, on the last lap only', () => {
    expect(of(taker.events, 'lastKilometre').map((e) => e.occurrence)).toEqual(['kite#1']);
  });

  it('finishes nobody at the end of the first lap', () => {
    const finishes = of(taker.events, 'finish');
    expect(finishes.length).toBeGreaterThan(0);
    for (const { before, after } of taker.frames) {
      const lead = Math.max(...after.riders.map((r) => r.s));
      if (lead < FINISH) {
        expect(after.riders.every((r) => r.finishTime === null)).toBe(true);
      }
      for (const [i, r] of after.riders.entries()) {
        if (r.finishTime !== null && (before.riders[i] as Rider).finishTime === null) {
          expect(r.s).toBeGreaterThanOrEqual(FINISH);
          expect((before.riders[i] as Rider).s).toBeLessThan(FINISH);
        }
      }
    }
    expect(new Set(finishes.map((f) => f.occurrence))).toEqual(new Set(['finish#1']));
  });

  it('crosses the seam with no jump in position, speed or lean, and nothing happening', () => {
    let crossings = 0;
    for (const { before, after } of taker.frames) {
      after.riders.forEach((r, i) => {
        const was = before.riders[i] as Rider;
        // Nothing moves further than the top speed allows in a step, seam or no seam.
        expect(r.s - was.s).toBeLessThan(0.75);
        expect(r.s - was.s).toBeGreaterThanOrEqual(0);
        if (was.s < LAP && r.s >= LAP) {
          crossings++;
          expect(Math.abs(r.v - was.v)).toBeLessThan(0.3);
          expect(Math.abs(r.lean - was.lean)).toBeLessThan(0.05);
          expect(Math.abs(r.d - was.d)).toBeLessThan(0.2);
        }
      });
      // A step in which the player crosses the seam holds no event: no piece stands on it.
      const me = after.riders[0] as Rider;
      if ((before.riders[0] as Rider).s < LAP && me.s >= LAP) expect(after.events).toEqual([]);
    }
    expect(crossings).toBe(taker.race.riders.length);
  });

  it('gives sane readouts all the way round, the seam included', () => {
    const finite = (value: unknown, path = ''): void => {
      if (typeof value === 'number') expect(Number.isFinite(value), path).toBe(true);
      else if (Array.isArray(value)) value.forEach((v, i) => finite(v, `${path}[${i}]`));
      else if (value && typeof value === 'object') {
        for (const [k, v] of Object.entries(value)) finite(v, `${path}.${k}`);
      }
    };
    taker.frames.forEach(({ after }, i) => {
      if (i % 15 !== 0) return;
      finite(raceReadout(after, track), 'readout');
      finite(raceSituation(after, track), 'situation');
      const ahead = roadAhead(track, (after.riders[0] as Rider).s, 200, 40);
      finite(ahead, 'roadAhead');
      expect(ahead.points).toHaveLength(41);
    });
  });

  it('counts down to the next KOM and to the finish across laps', () => {
    const at = (s: number) => {
      const race = createRace(ROSTER, track.course);
      return raceReadout(
        { ...race, riders: race.riders.map((r, i) => (i === 0 ? { ...r, s } : r)) },
        track,
      );
    };
    expect(at(100).toKom).toBe(20);
    expect(at(340).toKom).toBe(180);
    expect(at(340).toFinish).toBe(450);
    expect(at(740).toKom).toBeNull();
    expect(at(740).toFinish).toBe(50);
    expect(at(100).sector).toBe('flat');
    expect(at(700).sector).toBe('rolling');
    expect(at(500).sector).toBe('flat');
  });

  it('shows the road ahead through the seam, with the next lap’s marks', () => {
    const marks = roadAhead(track, 380, 200, 20).marks;
    expect(marks).toEqual([
      { kind: 'feed', ahead: 60 },
      { kind: 'kom', ahead: 140 },
    ]);
    // The ground itself rises and falls as it does on the lap before.
    const ahead = roadAhead(track, 380, 100, 20);
    expect(ahead.points.every((p) => Number.isFinite(p.rise))).toBe(true);
    expect(ahead.max).toBeGreaterThan(ahead.min);
  });

  it('classifies everyone as finished, in order, with no projection', () => {
    const table = results(taker.race, track);
    expect(table).toHaveLength(ROSTER.length);
    expect(table.every((r) => r.status === 'finished')).toBe(true);
    const settled = settleRace(taker.race, track);
    expect(settled.riders.every((r) => r.finishTime !== null)).toBe(true);
    const times = table.map((r) => r.totalTime as number);
    expect(times).toEqual([...times].sort((a, b) => a - b));
    // 790 m cannot be ridden faster than top speed, and a ridden finish is a real time.
    expect(Math.min(...times)).toBeGreaterThan(FINISH / 42);
  });
});

describe('a rider who stays off the feed side', () => {
  const miss = ride(lane(1.0));

  it('misses all four bottles, and is told so each time', () => {
    expect(of(miss.events, 'grab').filter((g) => g.rider === 0)).toEqual([]);
    expect(of(miss.events, 'missedBottle').map((e) => e.occurrence)).toEqual([
      'feed-a#0',
      'feed-b#0',
      'feed-a#1',
      'feed-b#1',
    ]);
    expect(miss.race.riders[0]?.bottlesTaken).toEqual([]);
  });
});

describe('the cups on the loop', () => {
  const staged = (s: number, d: number): Race => {
    const race = createRace(ROSTER, track.course);
    return {
      ...race,
      riders: race.riders.map((r, i) =>
        i === 0
          ? { ...r, s, d, v: 16, effort: { ...r.effort, matches: 0 } }
          : { ...r, s: s - 300 - i * 5, d: 0.8 },
      ),
    };
  };
  const take = (race: Race): RaceEvent | undefined => {
    let now = race;
    for (let i = 0; i < 120 && !now.events.some((e) => e.type === 'pickup'); i++) {
      now = stepRace(now, { steer: 0, action: false }, track);
    }
    return now.events.find((e) => e.type === 'pickup');
  };

  it('is one cup, met on each lap, named for the lap it was taken on', () => {
    expect(take(staged(274, 2.5))).toMatchObject({ index: 1, rider: 0, occurrence: 'cup-b#0' });
    expect(take(staged(674, 2.5))).toMatchObject({ index: 1, rider: 0, occurrence: 'cup-b#1' });
  });

  it('is not there to take where no cup stands on either lap', () => {
    expect(take(staged(474, 3.3))?.type).not.toBe('pickup');
  });

  it('comes back after its respawn, so the second lap can have it again', () => {
    let race = staged(274, 2.5);
    while (!race.events.some((e) => e.type === 'pickup')) {
      race = stepRace(race, { steer: 0, action: false }, track);
    }
    expect(race.pickups[1]?.taken).toBe(true);
    const gone = race.time;
    while (race.pickups[1]?.taken) race = stepRace(race, { steer: 0, action: false }, track);
    expect(race.time - gone).toBeGreaterThan(3);
    expect(race.time - gone).toBeLessThan(5);
  });
});

describe('how long the field is given to finish', () => {
  it('scales with the course: 240 s for 2000 m, so 96 s for the 800 m of two laps', () => {
    expect(settleSeconds(loopCourse(2))).toBe(96);
    expect(settleSeconds(loopCourse(1))).toBe(48);
  });
});
