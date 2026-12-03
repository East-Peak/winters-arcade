import { describe, expect, it } from 'vitest';
import { TUNING } from '../sim';
import { loadTrack, sampleAt } from '../track';
import { GAME } from './config';
import { holdLaneSteer } from './dynamics';
import { newMoto, patrolOffset, stepSuspicion } from './moto';
import { stepRace } from './race';
import { scene } from './testScene';
import type { Control, Race } from './types';

const track = loadTrack('winters');
const OVER = -1;
const LEGAL = 1.8;
const MOTO_RANGE = TUNING.centerline.motoRange;

/** Where the patrol is farthest ahead of the rider (the swing at its peak), a lap's worth of road in. */
const FARTHEST_S =
  ((Math.PI / 2 - GAME.moto.phase) / (2 * Math.PI)) * GAME.moto.period + 2 * GAME.moto.period;

function lane(race: Race, target: number): Control {
  const me = race.riders[0]!;
  const { curvature } = sampleAt(track, me.s);
  const steer = (target - me.d) * 1.6 + holdLaneSteer(me.v, curvature);
  return { steer: Math.max(-1, Math.min(1, steer)), action: false };
}

/** The rider alone on the road at `s`, the ref at the far end of its patrol. */
function alone(s: number): Race {
  const race = scene([{ s, d: LEGAL, v: 11 }], [], track);
  return { ...race, moto: newMoto(s) };
}

interface Ride {
  readonly bustAt: readonly number[];
  readonly peakSuspicion: number;
  readonly finalSuspicion: number;
  readonly disqualified: boolean;
}

/** Rides `seconds`, over the line whenever `over(t, race)` says so. */
function ride(start: Race, seconds: number, over: (t: number, race: Race) => boolean): Ride {
  let race = start;
  const bustAt: number[] = [];
  let peak = 0;
  for (let i = 0; i < seconds / GAME.dt && race.phase === 'racing'; i++) {
    const t = i * GAME.dt;
    race = stepRace(race, lane(race, over(t, race) ? OVER : LEGAL), track);
    peak = Math.max(peak, race.moto.suspicion);
    if (race.events.some((e) => e.type === 'bust')) bustAt.push(t);
  }
  return {
    bustAt,
    peakSuspicion: peak,
    finalSuspicion: race.moto.suspicion,
    disqualified: race.phase === 'disqualified',
  };
}

describe('the radio: time over the line while the ref is far builds suspicion', () => {
  const far = { playerOver: true, inRange: false, dt: 1 };

  it('grows while the rider is over the line and the ref is out of range', () => {
    const next = stepSuspicion(newMoto(0), far);
    expect(next.suspicion).toBeCloseTo(GAME.moto.radioRate, 9);
  });

  it('does not grow while the ref is in range (the bust rules own that)', () => {
    const next = stepSuspicion(newMoto(0), { ...far, inRange: true });
    expect(next.suspicion).toBe(0);
  });

  it('decays when the rider is clean, and never below zero', () => {
    const wary = { ...newMoto(0), suspicion: 3 };
    const next = stepSuspicion(wary, { ...far, playerOver: false });
    expect(next.suspicion).toBeCloseTo(3 - GAME.moto.radioDecay, 9);
    expect(stepSuspicion(newMoto(0), { ...far, playerOver: false, dt: 99 }).suspicion).toBe(0);
  });

  it('holds still while over the line with the ref in range', () => {
    const wary = { ...newMoto(0), suspicion: 3 };
    expect(stepSuspicion(wary, { ...far, inRange: true }).suspicion).toBe(3);
  });

  it('is capped, so the patrol never closes past its floor for good', () => {
    const next = stepSuspicion({ ...newMoto(0), suspicion: 99 }, far);
    expect(next.suspicion).toBe(GAME.moto.maxSuspicion);
    const closest = patrolOffset(FARTHEST_S, GAME.moto.maxSuspicion);
    expect(closest).toBeLessThanOrEqual(MOTO_RANGE);
  });

  it('decays from the cap to nothing in 10 to 15 seconds of clean riding', () => {
    const seconds = GAME.moto.maxSuspicion / GAME.moto.radioDecay;
    expect(seconds).toBeGreaterThanOrEqual(10);
    expect(seconds).toBeLessThanOrEqual(15);
  });
});

describe('persistent line-crossers are caught (real sim, rider alone on the road)', () => {
  it('a rider continuously over the line, ref at its farthest, is busted within 15 s', () => {
    const r = ride(alone(FARTHEST_S), 30, () => true);
    expect(r.bustAt.length).toBeGreaterThan(0);
    expect(r.bustAt[0]!).toBeLessThanOrEqual(15);
  });

  it('a rider over the line about half the time, in bursts, gets a first bust within 40 s', () => {
    for (const [on, off] of [
      [2, 2],
      [5, 5],
      [10, 10],
    ] as const) {
      for (const phase of [0, 0.25, 0.5, 0.75]) {
        const start = alone(FARTHEST_S + phase * GAME.moto.period);
        const r = ride(start, 60, (t) => t % (on + off) < on);
        expect(r.bustAt[0], `${on}/${off} phase ${phase}`).toBeLessThanOrEqual(40);
      }
    }
  });

  it('a quick dip over the line now and then, with the ref far, builds nothing lasting', () => {
    // At most one dip of 0.8 s in 30 s, and only while the ref is more than 80 m off.
    let lastDip = -Infinity;
    let dipping = 0;
    const r = ride(alone(600), 400, (t, race) => {
      if (dipping > 0) {
        dipping -= GAME.dt;
        return true;
      }
      if (t - lastDip >= 30 && Math.abs(race.moto.offset) > 80) {
        lastDip = t;
        dipping = 0.8;
        return true;
      }
      return false;
    });
    expect(r.bustAt).toEqual([]);
    expect(r.disqualified).toBe(false);
    expect(r.finalSuspicion).toBeLessThan(0.5);
  });

  it('clean riding after a pursuit lets the ref drift back out', () => {
    let race = alone(FARTHEST_S);
    for (let i = 0; i < 6 / GAME.dt; i++) race = stepRace(race, lane(race, OVER), track);
    expect(race.moto.suspicion).toBeGreaterThan(2);
    for (let i = 0; i < 15 / GAME.dt && race.phase === 'racing'; i++) {
      race = stepRace(race, lane(race, LEGAL), track);
    }
    expect(race.moto.suspicion).toBe(0);
  });
});
