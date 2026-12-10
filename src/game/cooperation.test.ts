import { aiControl } from './brain';
import { firstOccurrence } from '../track';
import { describe, expect, it } from 'vitest';
import { loadTrack } from '../track';
import { CALM } from '../sim';
import { NO_WILD } from '../track/wild';
import { createRace, stepRace } from './race';
import { cupsKeptFrom } from './cups';
import { newCooperation, stepCooperation, workProbability, parseCooperation } from './cooperation';

const track = loadTrack('slice');
const riders = createRace(track).riders.map((r, i) => ({ ...r, s: 600 - i * 3, v: 22 }));
const step = (seed = 1, time = 0, p = 1) =>
  stepCooperation(newCooperation(seed, riders.length), riders, time, 2000, () => p);

describe('shared cooperation', () => {
  it('is opt-in, race-local, implies free cups and preserves default bytes', () => {
    expect(parseCooperation(new URLSearchParams('cooperation=1'))).toBe(true);
    expect(parseCooperation(new URLSearchParams('cooperation=true'))).toBe(false);
    const normal = createRace(track);
    expect(createRace(track, undefined, CALM, NO_WILD, { cooperation: false, seed: 7 })).toEqual(
      normal,
    );
    const race = createRace(track, undefined, CALM, NO_WILD, { cooperation: true, seed: 7 });
    expect(race.cooperation).toBeDefined();
    expect(stepRace(race, { steer: 0, action: false }, track).cooperation?.key).toBe(
      race.cooperation?.key,
    );
    expect(race.riders[0]!.profile.ally).toBe('rose');
    const clear = { ...race, riders: race.riders.map((r, i) => ({ ...r, s: i ? 0 : 600 })) };
    expect(cupsKeptFrom(clear, track, 0)).toBe(false);
  });
  it('admits four-plus workers, rotates a single puller, and holds decisions for 3s', () => {
    const first = step();
    expect(first.work.filter(Boolean).length).toBe(riders.length);
    expect(first.groups[0]!.queue.length).toBe(riders.length);
    const held = stepCooperation(first, riders, 2, 2000, () => 0);
    expect(held.work).toEqual(first.work);
    const turned = stepCooperation(
      { ...first, groups: first.groups.map((g) => ({ ...g, pulled: 8 })) },
      riders,
      8,
      2000,
      () => 1,
    );
    expect(turned.groups[0]!.puller).not.toBe(first.groups[0]!.puller);
    const committed = stepCooperation(first, riders, 3, 2000, () => 0);
    expect(committed.work[0]).toBe(true);
    expect(committed.work.slice(1).every((w) => !w)).toBe(true);
  });
  it('holds an approaching worker until it has actually taken its short pull', () => {
    const first = step();
    const approaching = {
      ...first,
      groups: first.groups.map((g) => ({ ...g, queue: [3, 4, 5], puller: 3 })),
    };
    const next = stepCooperation(approaching, riders, 4, 2000, () => 1);
    expect(next.groups[0]!.puller).toBe(3);
  });
  it('counts fractional seconds of actual pulling rather than sampling once a second', () => {
    const first = step();
    const pulling = riders.map((r, i) => ({ ...r, pushing: i === 0, draft: 0 }));
    const partial = stepCooperation(first, pulling, 0.25, 2000);
    expect(partial.pulls[0]).toBeCloseTo(0.25);
    expect(stepCooperation(partial, riders, 1, 2000).pulls[0]).toBeCloseTo(0.25);
  });
  it('rolls reproducibly on its own seed, including occasional trial pulls after stalls', () => {
    expect(step(12, 0, 0.5)).toEqual(step(12, 0, 0.5));
    expect(step(12, 0, 0.5).work).not.toEqual(step(13, 0, 0.5).work);
    let state = step(12, 0, 0);
    expect(state.groups[0]!.puller).toBe(-1);
    let trials = 0;
    for (let t = 1; t < 120; t++) {
      state = stepCooperation(state, riders, t, 2000, () => 0);
      trials += Number(state.groups[0]!.puller >= 0);
    }
    expect(trials).toBeGreaterThan(0);
  });
  it('credits actual exposed work, including the player, never an assigned job alone', () => {
    const first = step();
    const pulling = riders.map((r, i) => ({ ...r, pushing: i === 0, draft: 0 }));
    const earned = stepCooperation(first, pulling, 1, 2000);
    expect(earned.pulls[0]).toBe(1);
    expect(earned.pulls.slice(1).every((n) => n === 0)).toBe(true);
    const skipped = stepCooperation(first, riders, 1, 2000);
    expect(earned.recent[0]).toBeGreaterThan(skipped.recent[0]!);
    expect(
      workProbability({
        gap: 3,
        trend: 0,
        workers: 2,
        size: 4,
        legs: 1,
        matches: 2,
        allyAhead: false,
        remaining: 1000,
        reciprocity: 0.8,
        ahead: false,
      }),
    ).toBeGreaterThan(
      workProbability({
        gap: 3,
        trend: 0,
        workers: 2,
        size: 4,
        legs: 1,
        matches: 2,
        allyAhead: false,
        remaining: 1000,
        reciprocity: 0.1,
        ahead: false,
      }),
    );
  });
});

it('disables all catch-up power, and ticks move membership only once per second', () => {
  const base = createRace(track, undefined, CALM, NO_WILD, { cooperation: true, seed: 1 });
  const placed = (gap: number) => ({
    ...base,
    riders: base.riders.map((r, i) => ({
      ...r,
      s: i ? 500 + gap + i * 3 : 500,
      d: i ? 2.5 : 0.8,
      v: 20,
    })),
  });
  const a = stepRace(placed(50), { steer: 0, action: false }, track);
  const b = stepRace(placed(150), { steer: 0, action: false }, track);
  expect(a.riders[0]!.v).toBe(b.riders[0]!.v);
  expect(a.move).toBe(base.move);
});

it('keeps gap trend at a per-second scale across fractional observations', () => {
  const split = riders.map((r, i) => ({ ...r, s: r.s + (i === 0 ? 100 : 0) }));
  let state = stepCooperation(newCooperation(1, riders.length), split, 0, 2000);
  const seen: number[] = [];
  for (let t = 0.1; t < 3.01; t += 0.1)
    state = stepCooperation(
      state,
      split.map((r, i) => ({ ...r, s: r.s + (i === 0 ? t * 22 : 0) })),
      t,
      2000,
      (x) => {
        seen.push(x.trend);
        return 1;
      },
    );
  expect(Math.max(...seen)).toBeGreaterThan(0.5);
});

it('still steers to a feed while cooperating', () => {
  const base = createRace(track, undefined, CALM, NO_WILD, { cooperation: true, seed: 1 });
  const feed = firstOccurrence(track.course, 'feed');
  const field = base.riders.map((r, i) => ({
    ...r,
    s: feed.handUp - 20 - i * 3,
    d: 1.1,
    profile: { ...r.profile, takesBottle: true, attacksAt: [] },
  }));
  const state = stepCooperation(base.cooperation!, field, 0, 2000, () => 1);
  const control = aiControl(1, { ...base, riders: field, cooperation: state }, track);
  expect(control.steer).toBeGreaterThan(0.5);
});

it('remembers sitting on even when the rider never volunteers for a queue slot', () => {
  const first = step();
  const unwilling = {
    ...first,
    decided: 99,
    work: first.work.map((_, i) => i !== 0),
    groups: first.groups.map((g) => ({ ...g, queue: g.queue.slice(1), puller: 1 })),
  };
  const skipped = stepCooperation(unwilling, riders, 1, 2000);
  expect(skipped.opportunities[0]).toBeGreaterThan(0);
});

it('uses shared defection dice instead of landmark attack scripts', () => {
  const base = createRace(track, undefined, CALM, NO_WILD, { cooperation: true, seed: 1 });
  const field = base.riders.map((r) => ({
    ...r,
    s: 600,
    profile: { ...r.profile, attacksAt: [0] },
  }));
  const state = stepCooperation(base.cooperation!, field, 0, 2000, () => 1);
  const race = { ...base, riders: field, cooperation: { ...state, defect: field.map(() => true) } };
  const control = aiControl(1, race, track);
  expect(control.action).toBe(true);
  expect(control.opportunistic).toBe(true);
  const quiet = aiControl(
    1,
    { ...race, cooperation: { ...state, defect: field.map(() => false) } },
    track,
  );
  expect(quiet.action).toBe(false);
});

it('shared uncertainty can make a healthy bunch wait despite a live gap', () => {
  const split = riders.map((r, i) => ({ ...r, s: r.s + (i === 0 ? 100 : 0) }));
  let stalls = 0;
  for (let seed = 1; seed <= 30; seed++) {
    let state = newCooperation(seed, split.length);
    for (let time = 0; time < 60; time++) {
      state = stepCooperation(state, split, time, 2000);
      if (state.groups[1]!.stalled >= 6) stalls++;
    }
  }
  expect(stalls).toBeGreaterThan(0);
  expect(stalls).toBeLessThan(450);
});

it('a current pull commitment cannot simultaneously defect', () => {
  const split = riders.map((r, i) => ({ ...r, s: r.s + (i < 3 ? 100 : 0) }));
  for (let seed = 0; seed < 60; seed++) {
    const first = stepCooperation(newCooperation(seed, split.length), split, 0, 1000, () => 1);
    const held = stepCooperation(first, split, 3, 1000, () => 0);
    expect(held.work[0]).toBe(true);
    expect(held.defect[0]).toBe(false);
  }
});
