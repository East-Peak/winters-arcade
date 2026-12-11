import { describe, expect, it } from 'vitest';
import { acceleration } from './dynamics';
import { freeSpeed } from './brain/pace';
import { GAME } from './config';
import { sitInDrive, parseEffortMode, effortSuffix } from './sitIn';
import { tickSitInEffort } from '../sim/sitInEffort';
import { newEffort } from '../sim';

const v = freeSpeed(1, 0, 0);
const base = {
  v,
  grade: 0,
  headwind: 0,
  draft: 0,
  capacity: 1,
  target: v,
  pushing: false,
  boosting: 1,
  braking: false,
};
const drive = (change = {}) => sitInDrive({ ...base, ...change });
const legs = (power: number) => tickSitInEffort({ ...newEffort(), legs: 0.5 }, 1, power, 1).legs;

describe('sit-in demand from the existing equation of motion', () => {
  it('is neutral alone at flat tempo and recovers in shelter', () => {
    expect(drive().power).toBeCloseTo(1, 10);
    expect(legs(drive().power)).toBeCloseTo(0.5, 10);
    expect(legs(drive({ draft: 0.7 }).power)).toBeGreaterThan(0.5);
    expect(acceleration(v, 0, drive({ draft: 0.7 }).power, 0.7)).toBeCloseTo(0, 10);
  });
  it('coasts downhill, recovers faster than draft, and drains uphill or into a headwind', () => {
    const downhill = drive({ grade: -0.12 });
    expect(downhill.power).toBe(0);
    expect(downhill.reason).toBe('coasting');
    expect(legs(downhill.power)).toBeGreaterThan(legs(drive({ draft: 0.7 }).power));
    expect(legs(drive({ grade: 0.08 }).power)).toBeLessThan(0.5);
    expect(legs(drive({ headwind: 8 }).power)).toBeLessThan(0.5);
  });
  it('push spends legs even in shelter; braking only cuts power, without a recovery bonus', () => {
    expect(drive({ pushing: true, draft: 0.8 }).power).toBeCloseTo(1 + GAME.push.bonus);
    expect(legs(drive({ pushing: true, draft: 0.8 }).power)).toBeLessThan(0.5);
    expect(drive({ braking: true }).power).toBe(0);
    expect(legs(drive({ braking: true }).power)).toBe(legs(drive({ grade: -0.12 }).power));
  });
  it('bounds tempo power and follows a wheel without setting speed', () => {
    expect(drive({ target: v + 10 }).power).toBeLessThan(drive({ pushing: true }).power);
    expect(drive({ target: v - 3 }).power).toBeLessThan(drive().power);
  });
  it('requires the exact URL switch and gives combined modes distinct stores', () => {
    for (const query of ['', 'effort=1', 'effort=true', 'effort=other'])
      expect(parseEffortMode(new URLSearchParams(query))).toBeUndefined();
    expect(parseEffortMode(new URLSearchParams('effort=sit-in'))).toBe('sit-in');
    expect(effortSuffix(undefined)).toBe('');
    expect(effortSuffix('sit-in')).toBe('.effort-sit-in');
  });
});

it('accounts for a match from its own finite reserve, without multiplying the legs bill', () => {
  const boosted = drive({ boosting: 2.8 });
  expect(boosted.power).toBeGreaterThan(drive().power);
  expect(boosted.legPower).toBeCloseTo(1);
  expect(drive({ boosting: 2.8, pushing: true }).legPower).toBeCloseTo(1.35);
  expect(drive({ boosting: 2.8, braking: true }).legPower).toBe(0);
});

it('limits sustained hill tempo to one percent above capacity', () => {
  expect(drive({ grade: 0.15 }).power).toBeLessThanOrEqual(1.01);
});

it('does not lock tempo to a slower wheel when steering out to pass', async () => {
  const { tempoTarget } = await import('./sitIn');
  const { scene } = await import('./testScene');
  const race = scene([
    { s: 500, v: 15, d: 1.8 },
    { s: 503, v: 10, d: 2.35 },
  ]);
  expect(tempoTarget(race.riders[0]!, race.riders, 15)).toBeGreaterThanOrEqual(15);
});

it('keeps most of the draft speed benefit while using less than sustainable power', async () => {
  const { tempoPace } = await import('./sitIn');
  const target = tempoPace(1, 0, 0, 0.7);
  expect(target).toBeGreaterThan(v);
  const sheltered = drive({ v: target, target, draft: 0.7 });
  expect(sheltered.power).toBeLessThan(1);
  expect(1 / (legs(sheltered.power) - 0.5)).toBeLessThan(30);
});

it('soft pedals behind a slower wheel in the same lane instead of spending into contact braking', async () => {
  const { tempoTarget } = await import('./sitIn');
  const { scene } = await import('./testScene');
  const race = scene([
    { s: 500, v: 10, d: 1.8 },
    { s: 503, v: 10, d: 1.8 },
  ]);
  const target = tempoTarget(race.riders[0]!, race.riders, v);
  expect(target).toBe(10);
  expect(legs(drive({ v: 10, target, draft: 0.7 }).legPower)).toBeGreaterThan(0.5);
});

it('allows brief flat catch-up but keeps climbing tempo close to sustainable', () => {
  expect(drive({ target: v + 10 }).power).toBeCloseTo(1.15);
  expect(drive({ grade: 0.08, target: v + 10 }).power).toBeCloseTo(1.01);
});

it('preserves pack tempo within two percent of the old pedal power', async () => {
  const { tempoPace } = await import('./sitIn');
  const target = tempoPace(1, 0, 0, 0.8);
  expect(drive({ v: target, target, draft: 0.8 }).power).toBeGreaterThanOrEqual(0.98 - 1e-10);
});
