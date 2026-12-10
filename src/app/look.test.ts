import { expect, it } from 'vitest';
import { parseLook, setupLookRace, lookReady } from './look';
import { loadTrack } from '../track';
import { createRace, stepRace } from '../game/race';
import { fieldPlan } from '../game/field';
import { rosterFor } from '../game/roster';
import { GAME } from '../game/config';
const track = loadTrack('slice');
const race = () => createRace(track, rosterFor(track.course, fieldPlan(12)));
it('ignores inspection controls outside dev/probe and validates bounded numbers', () => {
  expect(parseLook(new URLSearchParams('at=200&t=3'), false)).toBeNull();
  expect(parseLook(new URLSearchParams('at=NaN&t=-1&pos=0&cam=bad'), true)).toMatchObject({
    at: 0,
    seconds: 0,
    position: 1,
    camera: null,
  });
  expect(
    parseLook(new URLSearchParams('probe&at=200&t=3&pos=4&cam=high&hud=0&freeze=1'), true),
  ).toMatchObject({ at: 200, seconds: 3, position: 4, camera: 'heli', hud: false, freeze: true });
  expect(parseLook(new URLSearchParams('probe&look=1&cam=chase&freeze=0'), true)).toMatchObject({
    camera: null,
    freeze: false,
  });
});
it('places the player exactly, forms a collision-free pack and preserves roster order', () => {
  const before = race();
  const look = parseLook(new URLSearchParams('at=500&pos=7'), true)!;
  const after = setupLookRace(before, track, look);
  expect(after.riders[0]!.s).toBe(500);
  expect(after.riders.filter((r) => r.s > 500)).toHaveLength(6);
  expect(after.riders.map((r) => r.profile.id)).toEqual(before.riders.map((r) => r.profile.id));
  expect(new Set(after.riders.map((r) => `${r.s}:${r.d}`)).size).toBe(12);
  expect(before).toEqual(race());
  expect(after.moto.s - after.riders[0]!.s).toBeCloseTo(before.moto.offset);
});
it('advances exactly whole fixed ticks, deterministically, without mutating the source', () => {
  const look = parseLook(new URLSearchParams('at=500&t=0.05'), true)!;
  let expected = setupLookRace(race(), track, { ...look, seconds: 0 });
  for (let i = 0; i < 3; i++) expected = stepRace(expected, { steer: 0, action: false }, track);
  expect(setupLookRace(race(), track, look)).toEqual(expected);
  expect(expected.time).toBeCloseTo(3 * GAME.dt);
});
it('only becomes ready after a successful fully baked frame at the requested state', () => {
  expect(lookReady(false, 0, false)).toBe(false);
  expect(lookReady(true, 1, false)).toBe(false);
  expect(lookReady(true, 0, true)).toBe(false);
  expect(lookReady(true, 0, false)).toBe(true);
});

it('leaves legacy probe visits alone and retains zero seed and old survey camera names', () => {
  expect(parseLook(new URLSearchParams('probe&seed=0'), true)).toBeNull();
  expect(parseLook(new URLSearchParams('probe&look=1&cam=wide'), true)?.camera).toBe('wide');
});

it('includes the separate RACER canvas in per-shot draw costs', async () => {
  const { lookCost } = await import('./look');
  expect(lookCost({ calls: 10, triangles: 100 }, { calls: '2', triangles: '50' })).toEqual({
    calls: 12,
    triangles: 150,
  });
  expect(lookCost({ calls: 10, triangles: 100 })).toEqual({ calls: 10, triangles: 100 });
});

it('isolates remembered picker state and leaves normal visits on their real storage', async () => {
  const { lookStorage } = await import('./look');
  let saved = 'remembered';
  const storage = {
    getItem: () => saved,
    setItem: (_key: string, value: string) => {
      saved = value;
    },
  };
  const inspection = lookStorage(true, storage);
  expect(inspection.getItem('picker')).toBeNull();
  inspection.setItem('picker', 'new');
  expect(saved).toBe('remembered');
  expect(lookStorage(false, storage)).toBe(storage);
});

it('draws inspection riders before a loop start on the preceding road without changing race rank', async () => {
  const { lookFrame } = await import('./look');
  const { frameView } = await import('../game/frame');
  const loop = loadTrack('winters');
  const start = createRace(loop, rosterFor(loop.course, fieldPlan(12)));
  const placed = setupLookRace(start, loop, parseLook(new URLSearchParams('at=0'), true)!);
  const view = frameView(placed, placed, 1, 0, loop);
  const drawn = lookFrame(view, loop);
  expect(drawn.riders[3]!.s).toBe(loop.length + placed.riders[3]!.s);
  expect(drawn.riders[0]!.s).toBe(0);
  expect(placed.riders[3]!.s).toBeLessThan(0);
});

it('inspects the moving title intro with its real autopilot at exact frame times', async () => {
  const { autopilot } = await import('./autopilot');
  const look = parseLook(new URLSearchParams('look=intro&t=3&freeze=1'), true)!;
  expect(look).toMatchObject({ intro: true, at: null, seconds: 3 });
  let expected = race();
  for (let i = 0; i < 180; i++) expected = stepRace(expected, autopilot(track, expected), track);
  expect(setupLookRace(race(), track, look)).toEqual(expected);
});
