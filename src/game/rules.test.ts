import { describe, expect, it } from 'vitest';
import { isHeld, TUNING } from '../sim';
import { loadSliceTrack } from '../track';
import { GAME } from './config';
import { holdLaneSteer } from './dynamics';
import { createRace, results, settleRace, stepRace } from './race';
import type { Control, Race, RaceEvent, Rider } from './types';
import { sampleAt } from '../track';

const track = loadSliceTrack();
const FINISH = track.landmarks.finish;
const SUMMIT = track.landmarks.summit;
const IDLE: Control = { steer: 0, action: false };

/** A race with the first riders placed by hand and everyone else parked far behind. */
function staged(patches: readonly Partial<Rider>[]): Race {
  const race = createRace();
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
    expect(next.events).toContainEqual({ type: 'kom', rider: 0 });
  });
});

describe('getting busted', () => {
  const lawless = holdLane(-2.6);

  it('caps speed at 50% from the very next step and for the whole hold', () => {
    let race = runUntil(createRace(), lawless, (_, events) =>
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
    let race = createRace();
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
    let race = runUntil(createRace(), lawless, (_, events) =>
      events.some((e) => e.type === 'bust'),
    );
    race = runUntil(race, holdLane(1.8), (_, events) => events.some((e) => e.type === 'released'));
    expect(race.events.some((e) => e.type === 'released')).toBe(true);
    const gap = race.moto.s - race.riders[0]!.s;
    expect(Math.abs(gap - GAME.moto.alongsideAhead)).toBeLessThan(3);
  });

  it('shepherds a held rider back to the legal side of the line', () => {
    let race = runUntil(createRace(), lawless, (_, events) =>
      events.some((e) => e.type === 'bust'),
    );
    race = runUntil(race, lawless, (_, events) => events.some((e) => e.type === 'released'));
    expect(race.riders[0]!.d).toBeGreaterThan(0);
  });
});
