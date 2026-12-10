import { expect, it } from 'vitest';
import { loadTrack } from '../track';
import { cooperatePlan } from './brain/cooperate';
import { viewOf } from './brain/view';
import { stepCooperation } from './cooperation';
import { fieldPlan } from './field';
import { createRace, stepRace } from './race';
import { rosterFor } from './roster';

it.each([30, 40])(
  'keeps the %i-rider closed-road spread and corner funnel with cooperation',
  (size) => {
    const base = loadTrack('slice');
    const course = { ...base.course, id: 'cats-hill-classic', kind: 'criterium' as const };
    const spans = [0, 0.02].map((curvature) => {
      const track = { ...base, course, samples: base.samples.map((s) => ({ ...s, curvature })) };
      const start = createRace(
        track,
        rosterFor(course, fieldPlan(size, { megaPack: true })),
        undefined,
        undefined,
        {
          cooperation: true,
          refRule: 'gamble',
          seed: 7,
        },
      );
      expect(start.riders).toHaveLength(size);
      expect(new Set(start.riders.map((r) => r.d)).size).toBe(8);
      expect(start.refRule).toBeUndefined();
      const riders = start.riders.map((r) => ({ ...r, s: 300, v: 12, d: 0 }));
      const cooperation = stepCooperation(start.cooperation!, riders, 1, 2000, () => 1);
      const race = {
        ...start,
        riders,
        cooperation: {
          ...cooperation,
          groups: cooperation.groups.map((g) => ({ ...g, puller: 1 })),
        },
      };
      expect(race.cooperation.groups).toHaveLength(1);
      const plans = riders.slice(1).map((_, i) => cooperatePlan(viewOf(i + 1, race, track)!));
      const lanes = plans.map((p) => p.lane!);
      expect(Math.min(...lanes)).toBeLessThan(0);
      expect(Math.max(...lanes)).toBeGreaterThan(0);
      expect(new Set(lanes).size).toBe(8);
      expect(plans.some((p) => p.control.push)).toBe(true);
      const next = stepRace(race, { steer: 0, action: false }, track);
      expect(next.cooperation?.key).toBe(race.cooperation.key);
      expect(next.events.some((e) => e.type === 'bust')).toBe(false);
      return Math.max(...lanes) - Math.min(...lanes);
    });
    expect(spans[1]).toBeLessThan(spans[0]! / 2);
  },
);

it('combines road referee gamble and cooperation while keeping the default race unchanged', () => {
  const track = loadTrack('slice');
  const before = JSON.stringify(createRace(track));
  const race = createRace(track, undefined, undefined, undefined, {
    refRule: 'gamble',
    cooperation: true,
    seed: 9,
  });
  expect(race.refRule).toBe('gamble');
  expect(race.cooperation).toBeDefined();
  const next = stepRace(race, { steer: 0, action: false }, track);
  expect(next.refRule).toBe('gamble');
  expect(next.cooperation?.key).toBe(race.cooperation?.key);
  expect(JSON.stringify(createRace(track))).toBe(before);
  expect(createRace(track, undefined, undefined, undefined, 'gamble')).toEqual(
    createRace(track, undefined, undefined, undefined, { refRule: 'gamble' }),
  );
});
