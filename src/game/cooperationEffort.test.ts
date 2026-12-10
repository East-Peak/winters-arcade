import { expect, it } from 'vitest';
import { cooperationPower } from '../sim/cooperationEffort';
import { CALM } from '../sim';
import { firstOccurrence, loadTrack } from '../track';
import { NO_WILD } from '../track/wild';
import { createRace, stepRace } from './race';
import type { Race } from './types';
const full = loadTrack('winters');
const track = { ...full, samples: full.samples.map((s) => ({ ...s, grade: 0, curvature: 0 })) };
function rider(legs: number, draft = false): Race {
  const base = createRace(track, undefined, CALM, NO_WILD, { cooperation: true });
  return {
    ...base,
    pickups: [],
    riders: base.riders.slice(0, draft ? 2 : 1).map((r, i) => ({
      ...r,
      s: 200 + i * 3,
      d: 1.1,
      v: 22,
      effort: { ...r.effort, legs },
    })),
  };
}
it('charges exposed cruising, restores sheltered legs, and makes tired cruising slower', () => {
  const control = { steer: 0, action: false };
  const fresh = stepRace(rider(0.8), control, track).riders[0]!;
  expect(fresh.effort.legs).toBeLessThan(0.8);
  expect(stepRace(rider(0.5, true), control, track).riders[0]!.effort.legs).toBeGreaterThan(0.5);
  expect(stepRace(rider(0.05), control, track).riders[0]!.v).toBeLessThan(fresh.v);
});
it('charges a match to legs', () => {
  const race = rider(0.5);
  const attacked = stepRace(race, { steer: 0, action: true }, track).riders[0]!;
  expect(attacked.effort.legs).toBeLessThan(0.45);
});

it('a free cup gives a match without forcing an automatic AI attack', () => {
  const base = rider(0.5, true);
  const race = {
    ...base,
    pickups: [{ ...createRace(track).pickups[0]!, s: 203, d: 1.1, taken: false }],
  };
  const next = stepRace(race, { steer: 0, action: false }, track);
  expect(next.events.some((e) => e.type === 'pickup')).toBe(true);
  expect(next.events.some((e) => e.type === 'windUp')).toBe(false);
});

it('a feed supplies a match without refilling tired legs', () => {
  const base = rider(0.3);
  const feed = firstOccurrence(track.course, 'feed');
  const race = { ...base, riders: base.riders.map((r) => ({ ...r, s: feed.handUp, d: 2.5 })) };
  const next = stepRace(race, { steer: 0, action: false }, track).riders[0]!;
  expect(next.effort.matches).toBe(race.riders[0]!.effort.matches + 1);
  expect(next.effort.legs).toBeLessThanOrEqual(0.3);
});

it('matches supply a short burst from remaining legs without restoring those legs', () => {
  let tired = rider(0.4);
  let fresh = rider(0.4);
  for (let i = 0; i < 2; i++) {
    tired = stepRace(tired, { steer: 0, action: true }, track);
    fresh = stepRace(fresh, { steer: 0, action: false }, track);
  }
  expect(tired.riders[0]!.effort.legs).toBeLessThan(0.4);
  expect(tired.riders[0]!.v).toBeGreaterThan(fresh.riders[0]!.v);
});

it('fatigue reduces the extra power from a match as well as sustained power', () => {
  const burst = (legs: number) => {
    const e = { legs, matches: 0, attackTimeLeft: 3, stack: 1 };
    return cooperationPower(e, 0) - cooperationPower({ ...e, attackTimeLeft: 0 }, 0);
  };
  expect(burst(0)).toBe(0);
  expect(burst(0.4)).toBeGreaterThan(0);
  expect(burst(0)).toBeLessThan(burst(1));
});
