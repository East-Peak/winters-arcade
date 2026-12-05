import { describe, expect, it } from 'vitest';
import { TUNING } from '../sim';
import { loadTrack, sampleAt } from '../track';
import { GAME } from './config';
import { holdLaneSteer } from './dynamics';
import { newMoto, noteCloseCall, patrolOffset, stepSuspicion, tooManyCloseCalls } from './moto';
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
    // At most one dip of 0.8 s in 35 s (three inside a minute is a bust of its own), and only while the ref is more than 80 m off.
    let lastDip = -Infinity;
    let dipping = 0;
    const r = ride(alone(600), 400, (t, race) => {
      if (dipping > 0) {
        dipping -= GAME.dt;
        return true;
      }
      if (t - lastDip >= 35 && Math.abs(race.moto.offset) > 80) {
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

describe('a third close call inside a minute is a bust, wherever the ref is', () => {
  const { closeCallWindow: WINDOW, closeCallLimit: LIMIT } = GAME.moto;

  it('counts close calls in a sliding window and forgets old ones', () => {
    expect(WINDOW).toBe(60);
    expect(LIMIT).toBe(3);
    let moto = newMoto(0);
    moto = noteCloseCall(moto, 0);
    moto = noteCloseCall(moto, 30);
    expect(tooManyCloseCalls(moto)).toBe(false);
    expect(tooManyCloseCalls(noteCloseCall(moto, 59.9))).toBe(true);
    // The first has aged out by 61 s: two in the window, not three.
    expect(tooManyCloseCalls(noteCloseCall(moto, 61))).toBe(false);
    expect(noteCloseCall(moto, 61).closeCalls).toEqual([30, 61]);
  });

  it('a close call is still one unit of suspicion and a glare', () => {
    const next = noteCloseCall(newMoto(0), 5);
    expect(next.suspicion).toBe(1);
    expect(next.glareLeft).toBeGreaterThan(0);
  });

  /** Dips over the line (1 s, so each is a close call) whenever the ref is far and 6 s have passed. */
  function dippingRider(
    start: Race,
    dips: number,
    gap = 6,
  ): { race: Race; bustAt: number; far: boolean; dipsAt: number[] } {
    let race = start;
    const dipsAt: number[] = [];
    let dipping = 0;
    let far = false;
    for (let i = 0; i < 120 / GAME.dt && race.phase === 'racing'; i++) {
      const t = i * GAME.dt;
      let over = false;
      if (dipping > 0) {
        dipping -= GAME.dt;
        over = true;
      } else if (
        dipsAt.length < dips &&
        (dipsAt.length === 0 || t - (dipsAt.at(-1) as number) >= gap) &&
        Math.abs(race.moto.offset) > MOTO_RANGE + 12
      ) {
        dipsAt.push(t);
        dipping = 1;
        over = true;
      }
      const before = race.moto.offset;
      race = stepRace(race, lane(race, over ? OVER : LEGAL), track);
      if (race.events.some((e) => e.type === 'bust')) {
        far = Math.abs(before) > MOTO_RANGE;
        return { race, bustAt: t, far, dipsAt };
      }
    }
    return { race, bustAt: -1, far, dipsAt };
  }

  it('the third dip inside a minute is busted with the ref out of range; two are not', () => {
    const two = dippingRider(alone(FARTHEST_S), 2);
    expect(two.bustAt).toBe(-1);
    const three = dippingRider(alone(FARTHEST_S), 3);
    expect(three.dipsAt.length).toBe(3);
    expect(three.dipsAt[2]! - three.dipsAt[0]!).toBeLessThan(WINDOW);
    expect(three.bustAt).toBeGreaterThanOrEqual(three.dipsAt[2]!);
    expect(three.bustAt).toBeLessThan(three.dipsAt[2]! + 2);
    expect(three.far).toBe(true);
    const bust = three.race.events.find((e) => e.type === 'bust');
    expect(bust).toMatchObject({ type: 'bust', busts: 1, cause: 'repeat' });
  });

  it('three dips more than a minute apart are not a bust', () => {
    const slow = dippingRider(alone(FARTHEST_S), 3, 31);
    expect(slow.dipsAt.length).toBe(3);
    expect(slow.dipsAt[2]! - slow.dipsAt[0]!).toBeGreaterThanOrEqual(WINDOW);
    expect(slow.bustAt).toBe(-1);
  });

  it('one long crossing is one close call, and is busted by the ref arriving, as before', () => {
    let race = alone(FARTHEST_S);
    let closeCalls = 0;
    let first: { t: number; cause: unknown } | null = null;
    for (let i = 0; i < 30 / GAME.dt && first === null; i++) {
      race = stepRace(race, lane(race, OVER), track);
      closeCalls += race.events.filter((e) => e.type === 'closeCall').length;
      const bust = race.events.find((e) => e.type === 'bust');
      if (bust) first = { t: i * GAME.dt, cause: (bust as { cause?: unknown }).cause };
    }
    expect(closeCalls).toBe(1);
    expect(first).not.toBeNull();
    expect(first!.cause).toBeUndefined();
    expect(first!.t).toBeGreaterThan(5);
    expect(first!.t).toBeLessThan(7);
  });
});
