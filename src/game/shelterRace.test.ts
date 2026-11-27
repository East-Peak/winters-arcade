import { describe, expect, it } from 'vitest';
import { CALM, shelterOf, type Wind } from '../sim';
import { loadTrack } from '../track/courses';
import { realHeadingAt } from '../track/query';
import { createRace, stepRace } from './race';
import { sheltersOf, windAt } from './shelters';
import type { Race, Rider } from './types';

const track = loadTrack('winters');
const LEAD_S = 500;
const heading = realHeadingAt(track, LEAD_S);

/** Two riders on the long flat: rider 0 leads at 20 m/s, rider 1 is 6 m behind, `at` m to the right of it. The rest are far back. */
function pair(wind: Wind, at: number): Race {
  const base = createRace(track, undefined, wind);
  const riders = base.riders.map((r, i): Rider => {
    if (i === 0) return { ...r, s: LEAD_S, d: 1.5, v: 20 };
    if (i === 1) return { ...r, s: LEAD_S - 6, d: 1.5 + at, v: 20 };
    return { ...r, s: 50 - i * 10, d: 2, v: 12 };
  });
  return { ...base, riders };
}

const crossWind = (speed: number, towardRight: boolean): Wind => ({
  from: ((((heading * 180) / Math.PI + (towardRight ? -90 : 90)) % 360) + 360) % 360,
  speed,
});

describe('the shelter in the race', () => {
  it('knows the wind where a rider is, and that calm has none', () => {
    expect(sheltersOf(createRace(track), track)).toBeUndefined();
    const race = pair(crossWind(4, true), 0);
    const here = windAt(race, track, LEAD_S);
    expect(here.cross).toBeCloseTo(4, 6);
    expect(here.head).toBeCloseTo(0, 6);
    expect(sheltersOf(race, track)?.[0]).toEqual(shelterOf(20, here.head, here.cross));
  });

  it('shelters a rider downwind of the wheel, and not one straight behind it', () => {
    const wind = crossWind(4, true);
    const shear = shelterOf(20, 0, 4).shear;
    const downwind = stepRace(pair(wind, shear * 6), { steer: 0, action: false }, track);
    expect(downwind.riders[1]?.draft).toBeGreaterThan(0);
    expect(downwind.riders[1]?.leader).toBe(0);
    const behind = stepRace(pair(wind, 0), { steer: 0, action: false }, track);
    expect(behind.riders[1]?.draft).toBe(0);
  });

  it('swings the other way when the wind blows from the other side', () => {
    const wind = crossWind(4, false);
    const shear = shelterOf(20, 0, -4).shear;
    expect(shear).toBeLessThan(0);
    const left = stepRace(pair(wind, shear * 6), { steer: 0, action: false }, track);
    expect(left.riders[1]?.draft).toBeGreaterThan(0);
    const wrongSide = stepRace(pair(wind, -shear * 6), { steer: 0, action: false }, track);
    expect(wrongSide.riders[1]?.draft).toBe(0);
  });

  it('is the old box in calm air', () => {
    const calm = stepRace(pair(CALM, 0), { steer: 0, action: false }, track);
    expect(calm.riders[1]?.draft).toBeGreaterThan(0);
  });
});
