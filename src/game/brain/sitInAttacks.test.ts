import { expect, it } from 'vitest';
import { loadTrack } from '../../track';
import { createRace } from '../race';
import { viewOf } from './view';
import { ridePlan } from './ride';

const track = loadTrack('slice');
const base = createRace(track);
const withMatch = {
  ...base,
  riders: base.riders.map((r) => ({
    ...r,
    s: 500,
    effort: { ...r.effort, attackTimeLeft: 2, stack: 1 },
  })),
};
it('teaches an opt-in rival to Push its own attack, just as the adapted human does', () => {
  expect(ridePlan(viewOf(1, { ...withMatch, effortMode: 'sit-in' }, track)!).control.push).toBe(
    true,
  );
});
it('leaves the default rival and opt-in tempo rider on their existing controls', () => {
  expect(ridePlan(viewOf(1, withMatch, track)!).control.push).toBeUndefined();
  expect(
    ridePlan(viewOf(1, { ...base, effortMode: 'sit-in' }, track)!).control.push,
  ).toBeUndefined();
});
