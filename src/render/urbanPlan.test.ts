import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { buildCompiledCourse } from '../track/courses/compiled';
import { toWorld } from '../track/query';
import { loadTrack } from '../track/courses';
import { registerCourseLook, urbanStyle } from './defaultLook';
import { planUrban, roadClear, boxesOverlap } from './urbanPlan';

const read = (id: string, file: string) =>
  JSON.parse(readFileSync(`courses-src/${id}/${file}.json`, 'utf8'));
const ids = readdirSync('courses-src').filter(
  (id) =>
    existsSync(`courses-src/${id}/out/game.json`) && read(id, 'out/game').kind === 'criterium',
);

describe('compiled urban street plans', () => {
  it('covers every criterium source with compiled output', () => {
    const sources = readdirSync('courses-src').filter(
      (id) =>
        existsSync(`courses-src/${id}/course.json`) && read(id, 'course').kind === 'criterium',
    );
    expect(sources.length).toBeGreaterThan(0);
    expect(ids.sort()).toEqual(sources.sort());
  });
  it.each(ids)(
    '%s is deterministic, populated on both sides and clear of the entire road',
    (id) => {
      const game = read(id, 'out/game');
      const track = buildCompiledCourse(id, game, read(id, 'out/road')).build(1);
      registerCourseLook(id, read(id, 'out/look'));
      const plan = planUrban(track, urbanStyle(track.course), game.corners);
      expect(plan).toEqual(planUrban(track, urbanStyle(track.course), game.corners));
      expect(plan.buildings.length).toBeGreaterThan(
        urbanStyle(track.course) === 'airport-flat-open' ? 2 : 8,
      );
      expect(plan.buildings.some((p) => p.lateral < 0)).toBe(true);
      expect(plan.buildings.some((p) => p.lateral > 0)).toBe(true);
      for (const p of plan.buildings) {
        expect(roadClear(track, p, 1), `${id} at ${p.s}`).toBe(true);
        expect(Math.abs(p.lateral) - p.hz).toBeGreaterThanOrEqual(8);
        for (const c of game.corners) {
          const d = Math.abs(p.s - c.gameM) % track.length;
          expect(Math.min(d, track.length - d)).toBeGreaterThanOrEqual(24 + p.hx);
        }
      }
      for (let i = 0; i < plan.buildings.length; i++)
        for (const b of plan.buildings.slice(i + 1))
          expect(boxesOverlap(plan.buildings[i]!, b)).toBe(false);
      expect(plan.placements.some((p) => p.prop === 'startGantry')).toBe(false);
      expect(plan.placements.some((p) => p.prop === 'crowdBarrier')).toBe(true);
      expect(plan.placements.some((p) => p.prop === 'lampPost')).toBe(
        urbanStyle(track.course) === 'city-streets' ||
          read(id, 'out/look').biome === 'business-park',
      );
    },
    20000,
  );
  it.each([
    'golden-state-criterium',
    'golden-state-circuit-race',
    'uc-davis-flatlands-circuit',
    'dash-for-cash',
    'shea-center-criterium',
  ])('%s has no storefronts', (id) => {
    const game = read(id, 'out/game');
    const track = buildCompiledCourse(id, game, read(id, 'out/road')).build(1);
    registerCourseLook(id, read(id, 'out/look'));
    expect(urbanStyle(track.course)).toBe(
      id === 'uc-davis-flatlands-circuit' ? 'airport-flat-open' : 'business-park',
    );
    expect(
      planUrban(track, urbanStyle(track.course), game.corners).buildings.every(
        (p) =>
          p.prop === 'officeBlock' &&
          Math.abs(p.lateral) === (read(id, 'out/look').biome === 'business-park' ? 40 : 30),
      ),
    ).toBe(true);
  });
  it.each(['winters', 'slice', 'berkeley', 'pescadero'])('leaves %s unplanned', (id) => {
    const track = loadTrack(id);
    registerCourseLook(id, read('cats-hill-classic', 'out/look'));
    expect(urbanStyle(track.course)).toBeUndefined();
    expect(planUrban(track, urbanStyle(track.course))).toEqual({ buildings: [], placements: [] });
  });
});

it('rejects a road segment through the middle of a footprint, including the closing edge', () => {
  const base = loadTrack('slice');
  const box = {
    prop: 'brickStorefront',
    x: 0,
    y: 0,
    z: 0,
    yaw: 0,
    s: 0,
    lateral: 20,
    hx: 8,
    hz: 10.5,
  };
  const sample = base.samples[0]!;
  const track = {
    ...base,
    course: { ...base.course, loop: {} },
    samples: [
      { ...sample, x: -40, z: 0 },
      { ...sample, x: -40, z: 40 },
      { ...sample, x: 40, z: 40 },
      { ...sample, x: 40, z: 0 },
    ],
  };
  expect(roadClear(track, box)).toBe(false);
  const openCourse = { ...track.course };
  Reflect.deleteProperty(openCourse, 'loop');
  expect(roadClear({ ...track, course: openCourse }, box)).toBe(true);
});

it('aligns barrier runs with the road, rather than pointing them into it', () => {
  const id = 'cats-hill-classic';
  const game = read(id, 'out/game');
  const track = buildCompiledCourse(id, game, read(id, 'out/road')).build(1);
  registerCourseLook(id, read(id, 'out/look'));
  for (const p of planUrban(track, urbanStyle(track.course), game.corners).placements.filter(
    (p) => p.prop === 'crowdBarrier',
  )) {
    const sample = toWorld(track, p.s, 0);
    expect(
      Math.abs(
        Math.sin(p.yaw) * Math.cos(sample.heading) + Math.cos(p.yaw) * Math.sin(sample.heading),
      ),
    ).toBeLessThan(0.15);
  }
});

it('keeps downtown street trees on their existing side', () => {
  const id = 'cats-hill-classic';
  const game = read(id, 'out/game');
  const track = buildCompiledCourse(id, game, read(id, 'out/road')).build(1);
  const trees = planUrban(track, 'city-streets', game.corners).placements.filter(
    (p) => p.prop === 'yardTree',
  );
  expect(trees.length).toBeGreaterThan(0);
  expect(trees.every((p) => p.lateral > 0)).toBe(true);
});

it('rejects distant road segments before rotated slab work', () => {
  const base = loadTrack('slice');
  const track = {
    ...base,
    samples: Array.from({ length: 4000 }, (_, i) => ({
      ...base.samples[0]!,
      x: i * 5,
      z: 1000,
    })),
  };
  const box = { prop: 'house', x: 0, y: 0, z: 0, yaw: 0.7, s: 0, lateral: 20, hx: 5, hz: 4 };
  const cos = vi.spyOn(Math, 'cos');
  try {
    expect(roadClear(track, box, 0.15)).toBe(true);
    expect(cos.mock.calls.length).toBeLessThan(20);
  } finally {
    cos.mockRestore();
  }
});
