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

  it('decays from the cap to nothing in 15 to 25 seconds of clean riding', () => {
    const seconds = GAME.moto.maxSuspicion / GAME.moto.radioDecay;
    expect(GAME.moto.radioDecay).toBe(0.3);
    expect(seconds).toBeGreaterThanOrEqual(15);
    expect(seconds).toBeLessThanOrEqual(25);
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
    // A dip of 0.8 s no more than once in 65 s (two inside a minute is a bust of its own), and only while the ref is out of range ahead.
    let lastDip = -Infinity;
    let dipping = 0;
    const r = ride(alone(600), 400, (t, race) => {
      if (dipping > 0) {
        dipping -= GAME.dt;
        return true;
      }
      if (t - lastDip >= 65 && race.moto.offset > MOTO_RANGE + 1) {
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
    // Suspicion builds only while the ref is out of range, which is rare now: start it wary.
    const start = alone(FARTHEST_S);
    let race: Race = { ...start, moto: { ...start.moto, suspicion: GAME.moto.maxSuspicion } };
    for (let i = 0; i < 25 / GAME.dt && race.phase === 'racing'; i++) {
      race = stepRace(race, lane(race, LEGAL), track);
    }
    expect(race.moto.suspicion).toBe(0);
  });
});

describe('a second close call inside a minute is a bust, wherever the ref is', () => {
  const { closeCallWindow: WINDOW, closeCallLimit: LIMIT } = GAME.moto;

  it('counts close calls in a sliding window and forgets old ones', () => {
    expect(WINDOW).toBe(60);
    expect(LIMIT).toBe(2);
    let moto = newMoto(0);
    moto = noteCloseCall(moto, 0);
    expect(tooManyCloseCalls(moto)).toBe(false);
    expect(tooManyCloseCalls(noteCloseCall(moto, 59.9))).toBe(true);
    // The first has aged out by 61 s: one in the window, not two.
    expect(tooManyCloseCalls(noteCloseCall(moto, 61))).toBe(false);
    expect(noteCloseCall(moto, 61).closeCalls).toEqual([61]);
  });

  it('a close call is still one unit of suspicion and a glare', () => {
    const next = noteCloseCall(newMoto(0), 5);
    expect(next.suspicion).toBe(1);
    expect(next.glareLeft).toBeGreaterThan(0);
  });

  /**
   * Dips over the line the moment the ref is out of range ahead (1 s by default: a close call, and
   * short enough that the ref is still out of range when it ends). The far end of the patrol is
   * narrow, so an earlier close call is seeded into the book `ago` seconds back. A longer dip
   * outlasts the ref's time out of range: it swings in and busts the crossing.
   */
  function dippingRider(
    ago: number,
    dipSeconds = 1,
  ): { race: Race; bustAt: number; far: boolean; dipAt: number } {
    // Already on the line, a few metres before the patrol's peak: the crossing is judged out of range.
    const s0 = FARTHEST_S - 10;
    const start: Race = { ...scene([{ s: s0, d: OVER, v: 11 }], [], track), moto: newMoto(s0) };
    let race: Race = { ...start, moto: { ...start.moto, closeCalls: [start.time - ago] } };
    let dipAt = -1;
    let dipping = 0;
    let far = false;
    for (let i = 0; i < 120 / GAME.dt && race.phase === 'racing'; i++) {
      const t = i * GAME.dt;
      let over = false;
      if (dipping > 0) {
        dipping -= GAME.dt;
        over = true;
      } else if (dipAt < 0) {
        dipAt = t;
        dipping = dipSeconds;
        over = true;
      }
      const before = race.moto.offset;
      race = stepRace(race, lane(race, over ? OVER : LEGAL), track);
      if (race.events.some((e) => e.type === 'bust')) {
        far = Math.abs(before) > MOTO_RANGE;
        return { race, bustAt: t, far, dipAt };
      }
    }
    return { race, bustAt: -1, far, dipAt };
  }

  it('a far crossing with a close call already in the book is a repeat bust; with none it is not', () => {
    // With no close call in the book, a short far dip is only a close call: no bust at all.
    const none = dippingRider(Infinity);
    expect(none.dipAt).toBeGreaterThanOrEqual(0);
    expect(none.bustAt).toBe(-1);
    // A long one is busted by the ref swinging into range: an ordinary bust, not a repeat.
    const long = dippingRider(Infinity, 8);
    expect(long.race.events.find((e) => e.type === 'bust')).not.toHaveProperty('cause');
    expect(long.race.events.find((e) => e.type === 'bust')).toBeDefined();
    const second = dippingRider(20);
    expect(second.dipAt).toBeGreaterThanOrEqual(0);
    expect(second.bustAt).toBeGreaterThanOrEqual(second.dipAt);
    expect(second.bustAt).toBeLessThan(second.dipAt + 2);
    expect(second.far).toBe(true);
    const bust = second.race.events.find((e) => e.type === 'bust');
    expect(bust).toMatchObject({ type: 'bust', busts: 1, cause: 'repeat' });
  });

  it('two close calls more than a minute apart are not a repeat bust', () => {
    // The same short far dip that is a repeat bust at 20 s is only a close call at 61 s.
    const slow = dippingRider(WINDOW + 1);
    expect(slow.dipAt).toBeGreaterThanOrEqual(0);
    expect(slow.bustAt).toBe(-1);
    // And a long one is busted by the ref coming into range, not as a repeat.
    const long = dippingRider(WINDOW + 1, 8);
    const bust = long.race.events.find((e) => e.type === 'bust');
    expect(bust).toBeDefined();
    expect(bust).not.toHaveProperty('cause');
  });

  it('one long crossing at the far end is busted by the ref swinging into range, not as a repeat', () => {
    let race = alone(FARTHEST_S);
    let closeCalls = 0;
    let first: { t: number; cause: unknown } | null = null;
    for (let i = 0; i < 30 / GAME.dt && first === null; i++) {
      race = stepRace(race, lane(race, OVER), track);
      closeCalls += race.events.filter((e) => e.type === 'closeCall').length;
      const bust = race.events.find((e) => e.type === 'bust');
      if (bust) first = { t: i * GAME.dt, cause: (bust as { cause?: unknown }).cause };
    }
    // The ref is out of range only near the peak (the patrol is in range about 59% of the cycle),
    // so a long crossing is caught within seconds: it measures 4.2 s from the peak to the range edge.
    expect(closeCalls).toBeLessThanOrEqual(1);
    expect(first).not.toBeNull();
    expect(first!.cause).toBeUndefined();
    expect(first!.t).toBeLessThan(6);
  });
});
