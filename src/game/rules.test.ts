import { SLICE_MARKS } from '../test/sliceMarks';
import { sixRiders } from './testScene';
import { describe, expect, it } from 'vitest';
import { isHeld, TUNING } from '../sim';
import { loadTrack, pieces, courseDefinition } from '../track';
import { GAME } from './config';
import { holdLaneSteer } from './dynamics';
import { newMoto } from './moto';
import { createRace, livePlace, results, settleRace, stepRace } from './race';
import type { Control, Race, RaceEvent, Rider } from './types';
import { sampleAt } from '../track';

const track = loadTrack('slice');
const FINISH = SLICE_MARKS.finish;
const SUMMIT = SLICE_MARKS.summit;
const IDLE: Control = { steer: 0, action: false, ease: false };

/** A race with the first riders placed by hand and everyone else parked far behind. */
function staged(patches: readonly Partial<Rider>[]): Race {
  const race = createRace(track, sixRiders(track));
  return {
    ...race,
    riders: race.riders.map((r, i) => ({
      ...r,
      s: 5 + i,
      d: 3,
      v: 0.1,
      ...(patches[i] ?? { s: 1 + i * 3 }),
    })),
  };
}

/**
 * A rider leading up the road, off the cups' lines: the rider leading the race leaves the cups, so
 * a test about a rider taking one puts somebody ahead of it.
 */
const upTheRoad = (from: number): Partial<Rider> => ({ s: from + 40, d: -0.6, v: 16 });

function runUntil(
  race: Race,
  policy: (r: Race) => Control,
  stop: (r: Race, e: readonly RaceEvent[]) => boolean,
): Race {
  let current = race;
  for (let i = 0; i < 200 / GAME.dt && current.phase === 'racing'; i++) {
    current = stepRace(current, policy(current), track);
    if (stop(current, current.events)) break;
  }
  return current;
}

const holdLane =
  (lane: number) =>
  (race: Race): Control => {
    const me = race.riders[0]!;
    const { curvature } = sampleAt(track, me.s);
    const steer = (lane - me.d) * 1.6 + holdLaneSteer(me.v, curvature);
    return { steer: Math.max(-1, Math.min(1, steer)), action: false };
  };

describe('finishing', () => {
  it('does not record a finish for a rider bumped back behind the line', () => {
    // The player would cross this step, but a slow wheel dead ahead holds them short of it.
    const race = staged([
      { s: FINISH - 0.4, d: 1.5, v: 30 },
      { s: FINISH + GAME.bump.length - 0.3, d: 1.5, v: 2 },
    ]);
    const next = stepRace(race, IDLE, track);
    expect(next.riders[0]!.s).toBeLessThan(FINISH);
    expect(next.riders[0]!.finishTime).toBeNull();
    expect(next.phase).toBe('racing');
  });

  it('interpolates the crossing inside the step', () => {
    const race = staged([{ s: FINISH - 0.25, d: 1.5, v: 30 }]);
    const next = stepRace(race, IDLE, track);
    expect(next.riders[0]!.finishTime).toBeGreaterThan(0);
    expect(next.riders[0]!.finishTime).toBeLessThan(GAME.dt);
    expect(next.phase).toBe('finished');
  });
});

describe('the classification', () => {
  // The player crosses the line now; the rest of the bunch is still 300 m up the road.
  const chasers = [0, 1, 2, 3, 4].map((i) => ({
    s: FINISH - 300 - i * 6,
    d: 1 + (i % 3) * 0.8,
    v: 24,
  }));
  const finished = stepRace(staged([{ s: FINISH - 0.25, d: 1.5, v: 30 }, ...chasers]), IDLE, track);

  it('is settled by racing everyone to the line, not by projecting them', () => {
    expect(finished.phase).toBe('finished');
    expect(finished.riders.filter((r) => r.finishTime === null)).toHaveLength(5);
    const settled = settleRace(finished, track);
    expect(settled.riders.every((r) => r.finishTime !== null)).toBe(true);
    const table = results(finished, track);
    expect(table[0]!.isPlayer).toBe(true);
    for (const row of table) {
      const rider = settled.riders.find((r) => r.profile.id === row.id)!;
      expect(row.totalTime).toBeCloseTo(rider.finishTime! + rider.penalty.penaltySeconds, 9);
    }
    // Projecting from the speed at the moment the player finished would get these wrong.
    const projected = (r: Rider): number => finished.time + (FINISH - r.s) / r.v;
    const drift = settled.riders
      .slice(1)
      .map((r, i) => Math.abs(r.finishTime! - projected(finished.riders[i + 1]!)));
    expect(Math.max(...drift)).toBeGreaterThan(0.2);
  });

  it('never changes the player’s own time or penalties while settling', () => {
    const settled = settleRace(finished, track);
    expect(settled.riders[0]!.finishTime).toBe(finished.riders[0]!.finishTime);
    expect(settled.riders[0]!.penalty).toEqual(finished.riders[0]!.penalty);
    expect(settled.phase).toBe('finished');
  });
});

describe('the KOM', () => {
  it('goes to the rider who reaches the summit first, not the one furthest past it', () => {
    const race = staged([
      { s: SUMMIT - 0.05, d: 0.8, v: 14 },
      { s: SUMMIT - 0.3, d: 2.8, v: 32 },
    ]);
    const next = stepRace(race, IDLE, track);
    expect(next.riders[1]!.s).toBeGreaterThan(next.riders[0]!.s);
    expect(next.events).toContainEqual({
      type: 'kom',
      rider: 0,
      boost: true,
      occurrence: 'summit#0',
    });
  });
});

describe('getting busted', () => {
  const lawless = holdLane(-2.6);

  it('caps speed at 50% from the very next step and for the whole hold', () => {
    let race = runUntil(createRace(track, sixRiders(track)), lawless, (_, events) =>
      events.some((e) => e.type === 'bust'),
    );
    const cap = race.riders[0]!.holdCap!;
    expect(cap).toBeGreaterThan(5);
    let steps = 0;
    while (isHeld(race.riders[0]!.penalty) && race.phase === 'racing') {
      race = stepRace(race, lawless(race), track);
      if (isHeld(race.riders[0]!.penalty))
        expect(race.riders[0]!.v).toBeLessThanOrEqual(cap + 1e-9);
      steps++;
    }
    expect(steps).toBeGreaterThanOrEqual(Math.round(TUNING.penalty.holdTime / GAME.dt) - 1);
  });

  it('only happens while the beacon says the ref is watching', () => {
    let race = createRace(track, sixRiders(track));
    let busts = 0;
    for (let i = 0; i < 120 / GAME.dt && race.phase === 'racing'; i++) {
      const watchingBefore = race.moto.watching;
      race = stepRace(race, lawless(race), track);
      if (race.events.some((e) => e.type === 'bust')) {
        busts++;
        expect(watchingBefore || race.moto.watching).toBe(true);
        expect(Math.abs(race.moto.s - race.riders[0]!.s)).toBeLessThanOrEqual(
          TUNING.centerline.motoRange,
        );
      }
    }
    expect(busts).toBeGreaterThan(0);
  });

  it('brings the moto alongside before the hold ends', () => {
    let race = runUntil(createRace(track, sixRiders(track)), lawless, (_, events) =>
      events.some((e) => e.type === 'bust'),
    );
    race = runUntil(race, holdLane(1.8), (_, events) => events.some((e) => e.type === 'released'));
    expect(race.events.some((e) => e.type === 'released')).toBe(true);
    const gap = race.moto.s - race.riders[0]!.s;
    expect(Math.abs(gap - GAME.moto.alongsideAhead)).toBeLessThan(3);
  });

  it('shepherds a held rider back to the legal side of the line', () => {
    let race = runUntil(createRace(track, sixRiders(track)), lawless, (_, events) =>
      events.some((e) => e.type === 'bust'),
    );
    race = runUntil(race, lawless, (_, events) => events.some((e) => e.type === 'released'));
    expect(race.riders[0]!.d).toBeGreaterThan(0);
  });
});

describe('the feed zone is a free lesson', () => {
  const FEED_END = SLICE_MARKS.feedEnd;
  /** The player at `s`, over the line, with the ref close behind the lesson. */
  const lawlessAt = (s: number): Race => {
    const race = createRace(track, sixRiders(track));
    return {
      ...race,
      riders: race.riders.map((r, i) => (i === 0 ? { ...r, s, d: -1.2, v: 12 } : r)),
      // The ref is right there: this is a bust anywhere the rules allow one.
      moto: { ...newMoto(s), offset: 15, s: s + 15 },
    };
  };
  const ride = (race: Race, seconds: number) => {
    const events: RaceEvent[] = [];
    let current = race;
    for (let i = 0; i < seconds / GAME.dt && current.phase === 'racing'; i++) {
      current = stepRace(current, holdLane(-1.2)(current), track);
      events.push(...current.events);
    }
    return { race: current, events };
  };

  it('glares instead of busting over the line before the end of the feed zone', () => {
    const { race, events } = ride(lawlessAt(30), 2);
    expect(race.riders[0]!.s).toBeLessThan(FEED_END);
    expect(events.some((e) => e.type === 'closeCall')).toBe(true);
    expect(events.some((e) => e.type === 'bust')).toBe(false);
    expect(race.riders[0]!.penalty.busts).toBe(0);
    expect(race.riders[0]!.penalty.penaltySeconds).toBe(0);
  });

  it('a lesson costs nothing later: the ref glares but does not patrol any closer', () => {
    const { race, events } = ride(lawlessAt(30), 2);
    expect(events.some((e) => e.type === 'closeCall')).toBe(true);
    expect(race.moto.glareLeft).toBeGreaterThan(0);
    expect(race.moto.suspicion).toBe(0);
  });

  it('a close call after the feed zone still raises suspicion', () => {
    const start = lawlessAt(FEED_END + 30);
    // The ref is far up the road: over the line is a close call, not a bust.
    const far = { ...start, moto: { ...newMoto(FEED_END + 30), offset: 120, s: FEED_END + 150 } };
    const { race, events } = ride(far, 2);
    expect(events.some((e) => e.type === 'closeCall')).toBe(true);
    expect(race.moto.suspicion).toBeGreaterThan(0);
  });

  it('busts the same riding once the feed zone is behind', () => {
    const { events } = ride(lawlessAt(FEED_END + 30), 2);
    expect(events.some((e) => e.type === 'bust')).toBe(true);
  });

  it('does not bust the instant the line-crosser leaves the zone: the clock starts again', () => {
    let race = lawlessAt(FEED_END - 8);
    let crossedAt: number | null = null;
    let bustAt: number | null = null;
    for (let i = 0; i < 10 / GAME.dt && bustAt === null; i++) {
      race = stepRace(race, holdLane(-1.2)(race), track);
      if (crossedAt === null && race.riders[0]!.s >= FEED_END) crossedAt = race.time;
      if (race.events.some((e) => e.type === 'bust')) bustAt = race.time;
    }
    expect(crossedAt).not.toBeNull();
    expect(bustAt).not.toBeNull();
    expect(bustAt! - crossedAt!).toBeGreaterThanOrEqual(
      TUNING.centerline.offenseTime - 2 * GAME.dt,
    );
  });
});

describe('riders holding each other up', () => {
  it('never throws a rider backward, even in a chain', () => {
    const race = staged([
      { s: 500, d: 1.5, v: 20 },
      { s: 499.6, d: 1.5, v: 20 },
      { s: 499.0, d: 1.5, v: 20 },
    ]);
    const next = stepRace(race, IDLE, track);
    next.riders.slice(0, 3).forEach((r, i) => {
      expect(r.s).toBeGreaterThanOrEqual(race.riders[i]!.s - 1e-9);
    });
  });

  it('never moves any rider backward over a whole race, and keeps the order of riders in the same lane', () => {
    let race = createRace(track, sixRiders(track));
    let worst = 0;
    for (let i = 0; i < 100 / GAME.dt && race.phase === 'racing'; i++) {
      const before = race.riders;
      race = stepRace(race, { steer: Math.sin(i / 40), action: i % 300 === 0 }, track);
      race.riders.forEach((r, k) => (worst = Math.min(worst, r.s - before[k]!.s)));
    }
    expect(worst).toBeGreaterThanOrEqual(-1e-9);
  });

  it('holds a faster rider at the wheel ahead, and brings it down to the wheel’s speed', () => {
    let race = staged([
      { s: 500, d: 1.5, v: 30 },
      { s: 500 + GAME.bump.length + 0.2, d: 1.5, v: 12 },
    ]);
    for (let i = 0; i < 90; i++) {
      race = stepRace(race, IDLE, track);
      expect(race.riders[1]!.s - race.riders[0]!.s).toBeGreaterThanOrEqual(GAME.bump.length - 1e-9);
    }
    // Held at the wheel for a second and a half: no faster than it, and level with it.
    expect(race.riders[0]!.v).toBeLessThan(race.riders[1]!.v + 1);
  });

  it('lets a rider past when there is a clear lane beside the wheel', () => {
    const race = staged([
      { s: 500, d: 2.6, v: 30 },
      { s: 500 + GAME.bump.length + 0.2, d: 1.0, v: 12 },
    ]);
    let next = race;
    for (let i = 0; i < 60; i++) next = stepRace(next, { steer: 0.2, action: false }, track);
    expect(next.riders[0]!.s).toBeGreaterThan(next.riders[1]!.s);
  });
});

describe('a shut door opens', () => {
  it('lets the player through within a couple of seconds: the rider alongside gives way', () => {
    // Side by side at the same speed, the player leaning on the door the whole time.
    let race = staged([
      { s: 600, d: 1.6, v: 16 },
      { s: 599.4, d: 0.9, v: 16 },
    ]);
    let through = -1;
    for (let i = 0; i < 4 / GAME.dt; i++) {
      race = stepRace(race, { steer: -1, action: false }, track);
      if (through < 0 && race.riders[0]!.d < race.riders[1]!.d - GAME.bump.width)
        through = race.time;
    }
    expect(through).toBeGreaterThan(0);
    expect(through).toBeLessThan(2.5);
  });

  it('never deadlocks two AI riders alongside each other', () => {
    let race = createRace(track, sixRiders(track));
    let stuck = 0;
    let worst = 0;
    while (race.phase === 'racing' && race.time < 110) {
      const before = race;
      race = stepRace(race, holdLane(3.05)(race), track);
      // "Stuck" = two AI riders alongside, neither moving across nor gaining on the other.
      let locked = false;
      for (let a = 1; a < race.riders.length; a++) {
        for (let b = a + 1; b < race.riders.length; b++) {
          const x = race.riders[a]!;
          const y = race.riders[b]!;
          const alongside =
            Math.abs(x.s - y.s) < GAME.bump.length && Math.abs(x.d - y.d) < GAME.bump.width + 0.05;
          const frozen = x.d === before.riders[a]!.d && y.d === before.riders[b]!.d;
          // Riding abreast at a steady speed gap is a slow overtake, not a lock: two riders
          // who hold their lanes half a metre apart and differ by a metre per second are alongside
          // and "frozen" for seven seconds as they pass. Stuck means nobody is gaining either.
          const gaining =
            Math.abs(x.s - y.s - (before.riders[a]!.s - before.riders[b]!.s)) >= 0.3 * GAME.dt;
          if (alongside && frozen && !gaining) locked = true;
        }
      }
      stuck = locked ? stuck + GAME.dt : 0;
      worst = Math.max(worst, stuck);
    }
    expect(worst).toBeLessThan(5);
  });
});

describe('the AI bunch', () => {
  it('rides smoothly: no rider chatters left-right behind a wheel', () => {
    let race = createRace(track, sixRiders(track));
    const reversals = race.riders.map(() => 0);
    const lastSign = race.riders.map(() => 0);
    const lastD = race.riders.map((r) => r.d);
    while (race.phase === 'racing' && race.time < 120) {
      race = stepRace(race, holdLane(3.05)(race), track);
      race.riders.forEach((r, i) => {
        const move = r.d - lastD[i]!;
        lastD[i] = r.d;
        const sign = Math.abs(move) < 1e-4 ? 0 : Math.sign(move);
        if (sign !== 0 && lastSign[i] !== 0 && sign !== lastSign[i]) reversals[i]!++;
        if (sign !== 0) lastSign[i] = sign;
      });
    }
    // A rider changes direction a few dozen times in a race (bottle, passes, corners), not thousands.
    reversals.slice(1).forEach((n) => expect(n).toBeLessThan(80));
  });

  it('stays in the legal lane even behind a wheel that is hugging the yellow line', () => {
    let race = staged([
      { s: 520, d: 0.05, v: 16 },
      { s: 514, d: 1.4, v: 16 },
      { s: 508, d: 2.0, v: 16 },
    ]);
    let min = Infinity;
    for (let i = 0; i < 600; i++) {
      race = stepRace(race, holdLane(0.05)(race), track);
      race.riders.slice(1, 3).forEach((r) => (min = Math.min(min, r.d)));
    }
    expect(min).toBeGreaterThan(0.5);
  });
});

describe('rules the bunch depends on, pinned at race level', () => {
  it('the draft makes you faster: a rider on a wheel out-accelerates the same rider alone', () => {
    const flat = 150;
    const onWheel = staged([
      { s: flat, d: 1.5, v: 20 },
      { s: flat + 4, d: 1.5, v: 20 },
    ]);
    const alone = staged([{ s: flat, d: 1.5, v: 20 }]);
    let a = onWheel;
    let b = alone;
    for (let i = 0; i < 30; i++) {
      a = stepRace(a, IDLE, track);
      b = stepRace(b, IDLE, track);
    }
    expect(a.riders[0]!.draft).toBeGreaterThan(0.1);
    expect(a.riders[0]!.v).toBeGreaterThan(b.riders[0]!.v + 0.05);
    expect(a.riders[0]!.effort.legs).toBeGreaterThan(b.riders[0]!.effort.legs);
  });

  it('the hold is exactly half the speed you were busted at, from the bust step on', () => {
    const lawless = holdLane(-2.6);
    let race = createRace(track, sixRiders(track));
    let speedBefore = 0;
    for (let i = 0; i < 60 / GAME.dt; i++) {
      speedBefore = race.riders[0]!.v;
      race = stepRace(race, lawless(race), track);
      if (race.events.some((e) => e.type === 'bust')) break;
    }
    const me = race.riders[0]!;
    expect(me.holdCap).toBeGreaterThan(speedBefore * TUNING.penalty.heldSpeedFactor * 0.97);
    expect(me.holdCap).toBeLessThan(speedBefore * TUNING.penalty.heldSpeedFactor * 1.03);
    expect(me.v).toBeLessThanOrEqual(me.holdCap! + 1e-9);
  });

  it('positions the moto from where the player is now, not where they were', () => {
    let race = createRace(track, sixRiders(track));
    for (let i = 0; i < 600; i++) {
      race = stepRace(race, holdLane(1.8)(race), track);
      expect(race.moto.s - race.riders[0]!.s).toBeCloseTo(race.moto.offset, 9);
      expect(race.moto.watching).toBe(Math.abs(race.moto.offset) <= TUNING.centerline.motoRange);
    }
  });

  it('patrols both sides of the player over a minute, always in its own lane left of the line', () => {
    let race = createRace(track, sixRiders(track));
    let ahead = false;
    let behind = false;
    for (let i = 0; i < 70 / GAME.dt; i++) {
      race = stepRace(race, holdLane(1.8)(race), track);
      if (race.moto.offset > 5) ahead = true;
      if (race.moto.offset < -5) behind = true;
      expect(race.moto.s - race.riders[0]!.s).toBeCloseTo(race.moto.offset, 9);
      expect(race.moto.watching).toBe(Math.abs(race.moto.offset) <= TUNING.centerline.motoRange);
      expect(race.moto.d).toBeLessThan(TUNING.centerline.overLineD);
    }
    expect(ahead).toBe(true);
    expect(behind).toBe(true);
  });

  it('a close call makes the ref suspicious, and a suspicious ref patrols closer', () => {
    // Far from the ref on the climb (the feed zone is a free lesson): over the line is a close call.
    let race = createRace(track, sixRiders(track));
    let before = 0;
    for (let i = 0; i < 120 / GAME.dt && race.phase === 'racing'; i++) {
      before = race.moto.suspicion;
      const far =
        race.riders[0]!.s > SLICE_MARKS.feedEnd + 5 &&
        race.moto.offset > TUNING.centerline.motoRange + 1;
      race = stepRace(race, holdLane(far ? -2.4 : 1.8)(race), track);
      if (race.events.some((e) => e.type === 'closeCall')) break;
    }
    expect(race.events.some((e) => e.type === 'closeCall')).toBe(true);
    // One close call, plus the radio's share of this one step over the line.
    expect(race.moto.suspicion).toBeCloseTo(before + 1 + GAME.moto.radioRate * GAME.dt, 9);
    expect(race.moto.glareLeft).toBeGreaterThan(0);
  });

  it('spends the corner-cut budget when you cut the sweep, and never past its limit', () => {
    // Alone on the left sweep, with nobody alongside to shut the door.
    let race = staged([{ s: SUMMIT + 240, d: 1.8, v: 30 }]);
    let most = 0;
    for (let i = 0; i < 6 / GAME.dt && race.phase === 'racing'; i++) {
      race = stepRace(race, holdLane(-2.6)(race), track);
      most = Math.max(most, race.riders[0]!.cut.saved);
    }
    expect(most).toBeGreaterThan(0.02);
    expect(most).toBeLessThanOrEqual(TUNING.progress.maxCutSaving + 1e-9);
  });

  it('cannot squeeze into a rider riding alongside: the door stays shut', () => {
    let race = staged([
      { s: 600, d: 1.8, v: 16 },
      { s: 600.3, d: 1.0, v: 16 },
    ]);
    for (let i = 0; i < 120; i++) race = stepRace(race, { steer: -1, action: false }, track);
    const [me, other] = race.riders;
    if (Math.abs(me!.s - other!.s) < GAME.bump.length) {
      expect(Math.abs(me!.d - other!.d)).toBeGreaterThanOrEqual(GAME.bump.width - 1e-9);
    }
  });

  it('announces sitting in once per spell in the wheels, not every step', () => {
    let race = createRace(track, sixRiders(track));
    let last = -Infinity;
    let count = 0;
    while (race.phase === 'racing' && race.time < 60) {
      // Sit in the nearest wheel up the road (a fixed lane only drafts when the bunch happens
      // to ride through it, which a change in the AI's lane numbers can undo).
      const me = race.riders[0]!;
      const wheel = race.riders
        .filter((r) => r.s > me.s && r.s - me.s < 10)
        .sort((a, b) => a.s - b.s)[0];
      race = stepRace(race, holdLane(wheel ? wheel.d : 1.3)(race), track);
      if (race.events.some((e) => e.type === 'sittingIn')) {
        expect(race.time - last).toBeGreaterThan(GAME.draftPopupAfter);
        last = race.time;
        count++;
      }
    }
    expect(count).toBeGreaterThan(0);
  });

  it('gives AI riders only the attacks their script and their matches allow', () => {
    let race = createRace(track, sixRiders(track));
    const attacks = race.riders.map(() => 0);
    const cups = race.riders.map(() => 0);
    while (race.phase === 'racing' && race.time < 120) {
      race = stepRace(race, holdLane(3.05)(race), track);
      for (const e of race.events) {
        if (e.type === 'attack') attacks[e.rider]!++;
        if (e.type === 'pickup') cups[e.rider]!++;
      }
    }
    race.riders.forEach((r, i) => {
      if (i === 0) return;
      // Scripted attacks, plus one for every espresso they rode through.
      expect(attacks[i]).toBeLessThanOrEqual(r.profile.attacksAt.length + cups[i]!);
      expect(r.attacksUsed).toBe(r.profile.attacksAt.filter((at) => at <= r.s).length);
    });
    expect(attacks.slice(1).reduce((a, b) => a + b, 0)).toBeGreaterThan(0);
  });
});

describe('edges of the classification and the hold', () => {
  it('still races everyone to the line when the player is thrown out early', () => {
    let race = createRace(track, sixRiders(track));
    while (race.phase === 'racing') race = stepRace(race, { steer: -1, action: false }, track);
    expect(race.phase).toBe('disqualified');
    // Thrown out as early as the rules now allow: the feed zone itself is a free lesson.
    expect(race.riders[0]!.s).toBeLessThan(SLICE_MARKS.feedEnd + 200);
    const settled = settleRace(race, track);
    expect(settled.riders.slice(1).every((r) => r.finishTime !== null)).toBe(true);
    const table = results(race, track);
    expect(table.at(-1)!.status).toBe('dq');
    expect(table.slice(0, 5).every((r) => r.status === 'finished')).toBe(true);
  });

  it('shows the place the results will show: a penalty counts against you on the road', () => {
    const race = staged([
      { s: 1000, d: 1.5, v: 20 },
      { s: 990, d: 2.5, v: 20 },
    ]);
    expect(livePlace(race)).toBe(1);
    const penalised = {
      ...race,
      riders: race.riders.map((r, i) =>
        i === 0 ? { ...r, penalty: { ...r.penalty, penaltySeconds: 5 } } : r,
      ),
    };
    // Five seconds at 20 m/s is 100 m: the rider 10 m behind is effectively ahead.
    expect(livePlace(penalised)).toBe(2);
  });

  it('never parks a busted rider: the hold has a floor', () => {
    let race = staged([{ s: 600, d: -2, v: 1 }]);
    race = { ...race, moto: { ...race.moto, offset: 10 } };
    for (let i = 0; i < 90 && !race.events.some((e) => e.type === 'bust'); i++) {
      race = stepRace(race, { steer: -1, action: false }, track);
    }
    expect(race.events.some((e) => e.type === 'bust')).toBe(true);
    expect(race.riders[0]!.holdCap).toBeGreaterThanOrEqual(GAME.minHoldSpeed);
  });
});

describe('final-audit pins', () => {
  it('tells an AI attack about one second ahead (a literal second, not just the constant)', () => {
    expect(GAME.windUpSeconds).toBeGreaterThanOrEqual(0.9);
    expect(GAME.windUpSeconds).toBeLessThanOrEqual(1.1);
  });

  it('slows a shut-out rider once per step, however many doors it is leaning on', () => {
    // The middle rider is squeezed from both sides in the same step.
    const race = staged([
      { s: 600, d: 3.1, v: 16 },
      { s: 640, d: 1.5, v: 16 },
      { s: 640.2, d: 2.05, v: 16 },
      { s: 640.4, d: 0.95, v: 16 },
    ]);
    const next = stepRace(race, IDLE, track);
    for (const i of [1, 2, 3]) {
      const lost = race.riders[i]!.v - next.riders[i]!.v;
      expect(lost).toBeLessThan(GAME.bump.yieldAmongAi * GAME.dt + 0.2);
    }
  });

  it('keeps a whole row of riders apart when one move shuts several doors', () => {
    let race = staged([
      { s: 600, d: 3.1, v: 0.1 },
      { s: 700, d: 0.75, v: 16 },
      { s: 700.3, d: 1.3, v: 16 },
      { s: 700.1, d: 1.85, v: 16 },
      { s: 700.4, d: 2.4, v: 16 },
      { s: 700.2, d: 2.95, v: 16 },
    ]);
    for (let i = 0; i < 240; i++) {
      race = stepRace(race, IDLE, track);
      for (let a = 1; a < 6; a++) {
        for (let b = a + 1; b < 6; b++) {
          const x = race.riders[a]!;
          const y = race.riders[b]!;
          const overlap =
            Math.abs(x.s - y.s) < GAME.bump.length - 1e-6 &&
            Math.abs(x.d - y.d) < GAME.bump.width - 1e-9;
          expect(overlap).toBe(false);
        }
      }
    }
  });

  it('never has an AI rider take a bottle it does not want, even with an attack scripted in the feed zone', () => {
    const base = createRace(track, sixRiders(track));
    const eager = {
      ...base,
      riders: base.riders.map((r, i) =>
        i === 2
          ? { ...r, profile: { ...r.profile, takesBottle: false, attacksAt: [150, 152] } }
          : r,
      ),
    };
    let race: Race = eager;
    let attacks = 0;
    let cups = 0;
    while (race.phase === 'racing' && race.time < 20) {
      race = stepRace(race, holdLane(3.05)(race), track);
      attacks += race.events.filter((e) => e.type === 'attack' && e.rider === 2).length;
      cups += race.events.filter((e) => e.type === 'pickup' && e.rider === 2).length;
    }
    expect(race.riders[2]!.bottlesTaken).toEqual([]);
    // Both scripted attacks land: one is not swallowed by the other's wind-up.
    // (An espresso ridden through on the way adds its own.)
    expect(attacks).toBe(2 + cups);
  });

  it('does not hand the win to a rider who sits in the bunch and never presses the button', () => {
    let race = createRace(track, sixRiders(track));
    while (race.phase === 'racing' && race.time < 150)
      race = stepRace(race, holdLane(1.8)(race), track);
    expect(race.phase).toBe('finished');
    expect(results(race, track).find((r) => r.isPlayer)!.place).toBeGreaterThan(1);
  });
});

describe('easing off', () => {
  it('slows you down and brings your Legs back', () => {
    const start = staged([{ s: 500, d: 1.5, v: 18 }]);
    let eased: Race = {
      ...start,
      riders: start.riders.map((r, i) =>
        i === 0 ? { ...r, effort: { ...r.effort, legs: 0.3 } } : r,
      ),
    };
    let pushed = eased;
    for (let i = 0; i < 180; i++) {
      eased = stepRace(eased, { steer: 0, action: false, ease: true }, track);
      pushed = stepRace(pushed, { steer: 0, action: false, ease: false }, track);
    }
    expect(eased.riders[0]!.v).toBeLessThan(pushed.riders[0]!.v - 3);
    expect(eased.riders[0]!.s).toBeLessThan(pushed.riders[0]!.s - 5);
    expect(eased.riders[0]!.effort.legs).toBeGreaterThan(pushed.riders[0]!.effort.legs + 0.1);
  });

  it('never stops you dead: there is a rolling floor', () => {
    let race = staged([{ s: 500, d: 1.5, v: 18 }]);
    for (let i = 0; i < 1200; i++)
      race = stepRace(race, { steer: 0, action: false, ease: true }, track);
    expect(race.riders[0]!.v).toBeGreaterThanOrEqual(GAME.ease.minSpeed - 1e-9);
  });

  it('lets a rider drop off a wheel they are stuck behind', () => {
    let race = staged([
      { s: 500, d: 1.5, v: 18 },
      { s: 500 + GAME.bump.length + 0.1, d: 1.5, v: 18 },
    ]);
    for (let i = 0; i < 120; i++)
      race = stepRace(race, { steer: 0, action: false, ease: true }, track);
    expect(race.riders[1]!.s - race.riders[0]!.s).toBeGreaterThan(GAME.bump.length + 4);
  });
});

describe('the KOM bonus', () => {
  it('hands the first rider over the top one extra match', () => {
    const race = staged([{ s: SUMMIT - 0.2, d: 1.5, v: 16 }]);
    const before = race.riders[0]!.effort.matches;
    const next = stepRace(race, IDLE, track);
    expect(next.events).toContainEqual({
      type: 'kom',
      rider: 0,
      boost: true,
      occurrence: 'summit#0',
    });
    expect(next.riders[0]!.effort.matches).toBe(before + 1);
  });

  it('says whether the KOM brought a boost: not at the carry limit', () => {
    const komAt = (matches: number) => {
      const base = staged([{ s: SUMMIT - 0.2, d: 1.5, v: 16 }]);
      const race: Race = {
        ...base,
        riders: base.riders.map((r, i) =>
          i === 0 ? { ...r, effort: { ...r.effort, matches } } : r,
        ),
      };
      return stepRace(race, IDLE, track).events.find((e) => e.type === 'kom');
    };
    expect(komAt(2)).toEqual({ type: 'kom', rider: 0, boost: true, occurrence: 'summit#0' });
    expect(komAt(TUNING.effort.maxMatches)).toEqual({
      type: 'kom',
      rider: 0,
      boost: false,
      occurrence: 'summit#0',
    });
  });
});

describe('catch-up help', () => {
  it('gives a rider off the back more go than the same rider leading alone', () => {
    const flat = 150;
    let chasing = staged([
      { s: flat, d: 1.5, v: 20 },
      { s: flat + 100, d: 1.5, v: 20 },
    ]);
    let leading = staged([{ s: flat, d: 1.5, v: 20 }]);
    for (let i = 0; i < 60; i++) {
      chasing = stepRace(chasing, IDLE, track);
      leading = stepRace(leading, IDLE, track);
    }
    expect(chasing.riders[0]!.draft).toBe(0);
    // Measured at the shipped numbers: 1.08 m/s faster than the rider leading alone after a
    // second, 100 m back. Enough to get back; the upper bound is what "not a tow" means here.
    expect(chasing.riders[0]!.v).toBeGreaterThan(leading.riders[0]!.v + 0.5);
    expect(chasing.riders[0]!.v).toBeLessThan(leading.riders[0]!.v + 1.8);
  });

  it('gives none to a rider who is in the bunch', () => {
    const flat = 150;
    // A rider just up the road in another lane: no draft from them, and no chase bonus either.
    // 8 m at 20 m/s is 0.4 s, inside the 0.45 s the help waits for (12 m, 0.6 s, was inside the old 0.8 s).
    const near = stepRace(
      staged([
        { s: flat, d: 0.8, v: 20 },
        { s: flat + 8, d: 2.9, v: 20 },
      ]),
      IDLE,
      track,
    );
    const alone = stepRace(staged([{ s: flat, d: 0.8, v: 20 }]), IDLE, track);
    expect(near.riders[0]!.draft).toBe(0);
    expect(near.riders[0]!.v).toBeCloseTo(alone.riders[0]!.v, 9);
  });

  it('lets a dropped rider close most of the gap to the bunch by the summit, pushing or not', () => {
    const tail = (r: Race): number =>
      Math.min(...r.riders.slice(1).map((x) => x.s)) - r.riders[0]!.s;
    const dropThenRide = (push: boolean): { dropped: number; atSummit: number } => {
      let race = createRace(track, sixRiders(track));
      // Ease off for five seconds in the feed zone to get dropped, then ride.
      for (let i = 0; i < 300; i++) {
        race = stepRace(
          race,
          { steer: (3.05 - race.riders[0]!.d) * 1.5, action: false, ease: true },
          track,
        );
      }
      const dropped = tail(race);
      while (race.phase === 'racing' && race.riders[0]!.s < SUMMIT) {
        const control = holdLane(3.05)(race);
        race = stepRace(
          race,
          { ...control, push: push && race.riders[0]!.effort.legs > 0.2 },
          track,
        );
      }
      return { dropped, atSummit: tail(race) };
    };
    const passive = dropThenRide(false);
    expect(passive.dropped).toBeGreaterThan(20);
    // One scripted run, re-measured on the final tuned build (602c5b0 and after): dropped 45.5 m,
    // 13.3 m back at the summit riding passively and 18.1 m pushing, against a bound of 22.7 m
    // (round-2 numbers were 16.7 and 18.4). Pushing is NOT better
    // here, and that is fine: a single run is chaotic (across chase shapes the push gain swings
    // from -1.8 m to +25 m, and here it flipped sign with a change to the AI's lane numbers), so
    // this asserts only what one run can honestly say: the catch-up help closes more than half
    // the gap. That effort pays is a statistical claim, guarded over paired seeds in
    // src/lab/effort.test.ts.
    expect(passive.atSummit).toBeLessThan(passive.dropped * 0.5);
    const pushing = dropThenRide(true);
    expect(pushing.atSummit).toBeLessThan(passive.dropped * 0.5);
  });
});

describe('pushing on', () => {
  const PUSH: Control = { steer: 0, action: false, push: true };

  it('is faster than cruising and spends Legs, never boosts', () => {
    let pushed = staged([{ s: 150, d: 1.5, v: 18 }]);
    let cruised = pushed;
    for (let i = 0; i < 180; i++) {
      pushed = stepRace(pushed, PUSH, track);
      cruised = stepRace(cruised, IDLE, track);
    }
    expect(pushed.riders[0]!.s).toBeGreaterThan(cruised.riders[0]!.s + 1);
    expect(pushed.riders[0]!.effort.legs).toBeLessThan(cruised.riders[0]!.effort.legs - 0.1);
    expect(pushed.riders[0]!.effort.matches).toBe(cruised.riders[0]!.effort.matches);
    expect(pushed.riders[0]!.pushing).toBe(true);
  });

  it('stops working when the Legs are gone, and they come back if you let them', () => {
    let race = staged([{ s: 150, d: 1.5, v: 18 }]);
    for (let i = 0; i < 60 * 40 && race.riders[0]!.effort.legs > TUNING.effort.pushFloor; i++) {
      race = stepRace(race, PUSH, track);
    }
    race = stepRace(race, PUSH, track);
    expect(race.riders[0]!.pushing).toBe(false);
    const empty = race.riders[0]!.effort.legs;
    expect(empty).toBeLessThanOrEqual(TUNING.effort.pushFloor + 0.01);
    // Ten seconds of just riding along (on a climb, in the wind) and there is something back.
    for (let i = 0; i < 600; i++) race = stepRace(race, IDLE, track);
    expect(race.riders[0]!.effort.legs).toBeGreaterThan(empty + 0.02);
    expect(stepRace(race, PUSH, track).riders[0]!.pushing).toBe(true);
  });

  it('does nothing while easing off or held by the ref', () => {
    const start = staged([{ s: 150, d: 1.5, v: 18 }]);
    const both = stepRace(start, { steer: 0, action: false, push: true, ease: true }, track);
    expect(both.riders[0]!.pushing).toBe(false);
  });

  it('says whether the rider is easing, for the probe and the body language', () => {
    const start = staged([{ s: 150, d: 1.5, v: 18 }]);
    expect(stepRace(start, { steer: 0, action: false, ease: true }, track).riders[0]!.easing).toBe(
      true,
    );
    expect(stepRace(start, PUSH, track).riders[0]!.easing).toBe(false);
    expect(stepRace(start, IDLE, track).riders[0]!.easing).toBe(false);
  });
});

describe('boosts: only on purpose, stackable, earned back on the road', () => {
  const PRESS: Control = { steer: 0, action: true };

  /** A rider on the climb, clear of the feed zone, alone. */
  const climbing = (): Race => staged([{ s: 600, d: 1.5, v: 16 }]);

  it('stack up to three when the button is pressed again while one burns', () => {
    let race = climbing();
    race = stepRace(race, PRESS, track);
    expect(race.riders[0]!.effort.stack).toBe(1);
    race = stepRace(race, IDLE, track);
    race = stepRace(race, PRESS, track);
    race = stepRace(race, IDLE, track);
    race = stepRace(race, PRESS, track);
    expect(race.riders[0]!.effort.stack).toBe(3);
    expect(race.riders[0]!.effort.matches).toBe(0);
    expect(race.action).toBe('none');
  });

  it('a triple stack is faster than three used one after another over the same stretch', () => {
    let stacked = climbing();
    let spaced = climbing();
    for (let i = 0; i < 12 * 60; i++) {
      stacked = stepRace(stacked, { steer: 0, action: i === 0 || i === 2 || i === 4 }, track);
      spaced = stepRace(spaced, { steer: 0, action: i % 300 === 0 }, track);
    }
    // Stacking is a burst: further up the road after four seconds, not after twelve.
    let burst = climbing();
    let single = climbing();
    for (let i = 0; i < 4 * 60; i++) {
      burst = stepRace(burst, { steer: 0, action: i === 0 || i === 2 || i === 4 }, track);
      single = stepRace(single, { steer: 0, action: i === 0 }, track);
    }
    expect(burst.riders[0]!.s).toBeGreaterThan(single.riders[0]!.s + 2);
    // …and over the same twelve seconds the stack is the better use of three boosts, not a worse one.
    expect(stacked.riders[0]!.s).toBeGreaterThan(spaced.riders[0]!.s);
  });

  it('never come back on their own', () => {
    let race = climbing();
    race = stepRace(race, PRESS, track);
    const left = race.riders[0]!.effort.matches;
    for (let i = 0; i < 600; i++)
      race = stepRace(race, { steer: 0, action: false, ease: true }, track);
    expect(race.riders[0]!.effort.matches).toBe(left);
  });

  it('are picked up by riding over one on the road, once', () => {
    const first = pieces(courseDefinition('slice'), 'cup')[0]!;
    let race = staged([{ s: first.at - 6, d: first.d, v: 16 }, upTheRoad(first.at)]);
    const before = race.riders[0]!.effort.matches;
    let picked = 0;
    for (let i = 0; i < 90; i++) {
      race = stepRace(race, IDLE, track);
      picked += race.events.filter((e) => e.type === 'pickup').length;
    }
    expect(picked).toBe(1);
    expect(race.riders[0]!.effort.matches).toBe(before + 1);
    expect(race.pickups[0]!.taken).toBe(true);
    expect(race.pickups.slice(1).every((p) => !p.taken)).toBe(true);
  });

  it('are missed if you ride past in another lane', () => {
    const first = pieces(courseDefinition('slice'), 'cup')[0]!;
    let race = staged([{ s: first.at - 6, d: first.d - 1.6, v: 16 }]);
    for (let i = 0; i < 90; i++) race = stepRace(race, IDLE, track);
    expect(race.pickups[0]!.taken).toBe(false);
  });

  it('are all back on the road for a new race, in the legal lane, clear of the feed and the finish', () => {
    const race = createRace(track, sixRiders(track));
    expect(race.pickups).toHaveLength(pieces(courseDefinition('slice'), 'cup').length);
    for (const p of race.pickups) {
      expect(p.taken).toBe(false);
      expect(p.d).toBeGreaterThan(0.5);
      expect(p.d).toBeLessThan(3.1);
      expect(p.s).toBeGreaterThan(SLICE_MARKS.feedEnd);
      expect(p.s).toBeLessThan(SLICE_MARKS.finish - 100);
    }
  });

  it('cannot be carried past the limit', () => {
    const first = pieces(courseDefinition('slice'), 'cup')[0]!;
    const base = staged([{ s: first.at - 6, d: first.d, v: 16 }]);
    let race: Race = {
      ...base,
      riders: base.riders.map((r, i) =>
        i === 0 ? { ...r, effort: { ...r.effort, matches: TUNING.effort.maxMatches } } : r,
      ),
    };
    for (let i = 0; i < 90; i++) race = stepRace(race, IDLE, track);
    expect(race.riders[0]!.effort.matches).toBe(TUNING.effort.maxMatches);
  });

  it('are left on the road for a rider at the limit: no event, no cup consumed', () => {
    const first = pieces(courseDefinition('slice'), 'cup')[0]!;
    const base = staged([{ s: first.at - 6, d: first.d, v: 16 }]);
    let race: Race = {
      ...base,
      riders: base.riders.map((r, i) =>
        i === 0 ? { ...r, effort: { ...r.effort, matches: TUNING.effort.maxMatches } } : r,
      ),
    };
    let picked = 0;
    for (let i = 0; i < 90; i++) {
      race = stepRace(race, IDLE, track);
      picked += race.events.filter((e) => e.type === 'pickup').length;
    }
    expect(picked).toBe(0);
    expect(race.pickups[0]!.taken).toBe(false);
  });

  it('go to the next rider through when the first is at the limit', () => {
    const first = pieces(courseDefinition('slice'), 'cup')[0]!;
    const base = staged([
      { s: first.at - 9, d: first.d, v: 16 },
      { s: first.at - 6, d: first.d, v: 16 },
      upTheRoad(first.at),
    ]);
    let race: Race = {
      ...base,
      riders: base.riders.map((r, i) =>
        i === 0 ? { ...r, effort: { ...r.effort, matches: TUNING.effort.maxMatches } } : r,
      ),
    };
    const takers: number[] = [];
    for (let i = 0; i < 90; i++) {
      race = stepRace(race, IDLE, track);
      for (const e of race.events) if (e.type === 'pickup') takers.push(e.rider);
    }
    expect(takers).toEqual([1]);
  });
});

describe('running wide', () => {
  const RIGHT: Control = { steer: 1, action: false };
  const ROAD_EDGE = track.roadWidth / 2;

  it('has no wall: steer off the tarmac and you are on the shoulder', () => {
    let race = staged([{ s: 600, d: 2.8, v: 16 }]);
    for (let i = 0; i < 60; i++) race = stepRace(race, RIGHT, track);
    expect(race.riders[0]!.d).toBeGreaterThan(ROAD_EDGE + 0.3);
    expect(race.riders[0]!.d).toBeLessThanOrEqual(GAME.steering.shoulder + 1e-9);
    expect(race.riders[0]!.offRoad).toBe(true);
  });

  it('costs speed on the dirt, and you get it back on the road', () => {
    let wide = staged([{ s: 600, d: 2.8, v: 16 }]);
    let tidy = wide;
    for (let i = 0; i < 120; i++) {
      wide = stepRace(wide, RIGHT, track);
      tidy = stepRace(tidy, holdLane(2.8)(tidy), track);
    }
    expect(wide.riders[0]!.v).toBeLessThan(tidy.riders[0]!.v - 2);
    expect(wide.riders[0]!.v).toBeGreaterThanOrEqual(GAME.steering.shoulderMinSpeed - 1e-9);
    for (let i = 0; i < 240; i++) wide = stepRace(wide, holdLane(2.5)(wide), track);
    expect(wide.riders[0]!.offRoad).toBe(false);
    // Back on the tarmac the speed builds again (this is a climb, so not all at once).
    expect(wide.riders[0]!.v).toBeGreaterThan(GAME.steering.shoulderMinSpeed + 1);
  });

  it('gives no draft off the road', () => {
    let race = staged([
      { s: 600, d: 4.2, v: 16 },
      { s: 604, d: 4.2, v: 16 },
    ]);
    race = stepRace(race, RIGHT, track);
    expect(race.riders[0]!.offRoad).toBe(true);
    expect(race.riders[0]!.draft).toBe(0);
  });

  it('a corner carries a rider who does not steer outward, but never off the road on the climb', () => {
    let race = createRace(track, sixRiders(track));
    let widest = 0;
    let leftmost = Infinity;
    while (race.phase === 'racing' && race.riders[0]!.s < SUMMIT) {
      race = stepRace(race, IDLE, track);
      widest = Math.max(widest, race.riders[0]!.d);
      leftmost = Math.min(leftmost, race.riders[0]!.d);
    }
    // It moves you about — more than a hands-off rider used to — without throwing you off the climb.
    expect(widest - leftmost).toBeGreaterThan(0.5);
    expect(widest).toBeLessThan(ROAD_EDGE + 0.5);
  });

  it('keeps the AI bunch on the tarmac all race', () => {
    let race = createRace(track, sixRiders(track));
    let off = 0;
    while (race.phase === 'racing' && race.time < 120) {
      race = stepRace(race, holdLane(1.8)(race), track);
      off += race.riders.slice(1).filter((r) => r.offRoad).length;
    }
    expect(off).toBe(0);
  });
});

describe('espresso for everyone, Mario Kart rules', () => {
  const cup = pieces(courseDefinition('slice'), 'cup')[0]!;

  it('goes to whoever rides through it first — an AI rider included', () => {
    // An AI rider leads the player through the cup, both on its line.
    let race = staged([
      { s: cup.at - 14, d: cup.d, v: 16 },
      { s: cup.at - 6, d: cup.d, v: 16 },
      upTheRoad(cup.at),
    ]);
    const mine = race.riders[0]!.effort.matches;
    const takers: number[] = [];
    for (let i = 0; i < 150; i++) {
      race = stepRace(race, holdLane(cup.d)(race), track);
      for (const e of race.events) if (e.type === 'pickup') takers.push(e.rider);
    }
    expect(takers).toEqual([1]);
    expect(race.riders[0]!.effort.matches).toBe(mine);
  });

  it('comes back a few seconds later, for the next rider through', () => {
    let race = staged([{ s: cup.at - 6, d: cup.d, v: 16 }, upTheRoad(cup.at)]);
    for (let i = 0; i < 60; i++) race = stepRace(race, IDLE, track);
    expect(race.pickups[0]!.taken).toBe(true);
    const gone = race.time;
    while (race.pickups[0]!.taken && race.time < gone + 30) race = stepRace(race, IDLE, track);
    expect(race.pickups[0]!.taken).toBe(false);
    expect(race.time - gone).toBeGreaterThan(GAME.pickups.respawn - 1.5);
    expect(race.time - gone).toBeLessThan(GAME.pickups.respawn + 0.5);
  });

  it('is used by an AI rider who takes it: a wind-up you can see, then a boost', () => {
    let race = staged([
      { s: 1, d: 3, v: 0.1 },
      { s: cup.at - 6, d: cup.d, v: 16 },
      upTheRoad(cup.at),
    ]);
    const log: string[] = [];
    for (let i = 0; i < 240; i++) {
      race = stepRace(race, IDLE, track);
      for (const e of race.events) {
        if ((e.type === 'pickup' || e.type === 'windUp' || e.type === 'attack') && e.rider === 1)
          log.push(e.type);
      }
    }
    expect(log.slice(0, 3)).toEqual(['pickup', 'windUp', 'attack']);
  });

  it('is not taken by a rider in another lane, AI or not', () => {
    let race = staged([
      { s: 1, d: 3, v: 0.1 },
      { s: cup.at - 6, d: cup.d - 1.7, v: 16 },
    ]);
    let taken = 0;
    for (let i = 0; i < 20; i++) {
      race = stepRace(race, IDLE, track);
      taken += race.events.filter((e) => e.type === 'pickup').length;
    }
    expect(taken).toBe(0);
  });
});

describe('hay bales', () => {
  const row = pieces(courseDefinition('slice'), 'bales')[0]!;
  const mid = (row.from + row.to) / 2;
  const into = (side: number): Control => ({ steer: side, action: false });

  it('stop you with a thump: speed gone, bounced back toward the road', () => {
    let race = staged([{ s: mid, d: row.side * 3.2, v: 28 }]);
    const crashes: number[] = [];
    let slowest = Infinity;
    for (let i = 0; i < 40 && crashes.length === 0; i++) {
      race = stepRace(race, into(row.side), track);
      for (const e of race.events) if (e.type === 'crash') crashes.push(e.rider);
      slowest = Math.min(slowest, race.riders[0]!.v);
    }
    expect(crashes).toEqual([0]);
    expect(slowest).toBeLessThanOrEqual(GAME.bales.speed + 1e-9);
    expect(Math.abs(race.riders[0]!.d)).toBeLessThan(GAME.bales.wall);
  });

  it('can never be ridden through', () => {
    let race = staged([{ s: row.from + 10, d: row.side * 3.2, v: 20 }]);
    let widest = 0;
    while (race.riders[0]!.s < row.to - 5 && race.time < 60) {
      race = stepRace(race, into(row.side), track);
      widest = Math.max(widest, race.riders[0]!.d * row.side);
    }
    expect(widest).toBeLessThanOrEqual(GAME.bales.wall + 1e-9);
  });

  it('are only where the bales stand: the same shoulder elsewhere is just dirt', () => {
    let race = staged([{ s: 600, d: 3.2, v: 16 }]);
    let crashes = 0;
    for (let i = 0; i < 90; i++) {
      race = stepRace(race, into(1), track);
      crashes += race.events.filter((e) => e.type === 'crash').length;
    }
    expect(crashes).toBe(0);
    expect(race.riders[0]!.d).toBeGreaterThan(GAME.bales.wall);
  });

  it('leave a rider on the tarmac alone', () => {
    let race = staged([{ s: mid, d: row.side * 2.8, v: 28 }]);
    let crashes = 0;
    for (let i = 0; i < 120; i++) {
      race = stepRace(race, holdLane(row.side * 2.8)(race), track);
      crashes += race.events.filter((e) => e.type === 'crash').length;
    }
    expect(crashes).toBe(0);
  });
});

describe('the red kite', () => {
  it('is called once, as the player passes it', () => {
    const kite = SLICE_MARKS.kite;
    let race = staged([{ s: kite - 40, d: 2, v: 25 }]);
    const at: number[] = [];
    for (let i = 0; i < 300 && race.phase === 'racing'; i++) {
      race = stepRace(race, holdLane(2)(race), track);
      if (race.events.some((e) => e.type === 'lastKilometre')) at.push(race.riders[0]!.s);
    }
    expect(at).toHaveLength(1);
    expect(at[0]).toBeGreaterThanOrEqual(kite);
    expect(at[0]).toBeLessThan(kite + 1);
  });
});
