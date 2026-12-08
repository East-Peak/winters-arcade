import { expect, it } from 'vitest';
import saved from '../../courses-src/pescadero/out/ring.json';
import { ringIndex } from './ringIndex';
import { runRings } from './run';
import { toGpx } from '../courseRoute/route';
import { ringFor } from './ringFor';
import type { CourseRing } from './courseRing';
const ring: CourseRing = {
  lapM: 1200,
  climbM: 30,
  points: [
    [0, 0, 0],
    [100, 0, 12],
    [0, 100, 3],
  ],
};
const gpx = toGpx([
  { lat: 0, lon: 0, ele: 0 },
  { lat: 0, lon: 0.01, ele: 20 },
]);
it('indexes height separately from climb with legacy defaults and shared maxima', () => {
  expect(
    ringIndex([
      { id: 'b', name: 'Bay', ring },
      {
        id: 'a',
        name: 'Ridge',
        ring: { ...ring, source: 'route', shape: 'point-to-point', climbM: 40 },
      },
    ]),
  ).toEqual({
    courses: [
      {
        id: 'a',
        name: 'Ridge',
        shape: 'point-to-point',
        lapM: 1200,
        climbM: 40,
        source: 'route',
        maxHeightM: 12,
      },
      {
        id: 'b',
        name: 'Bay',
        shape: 'loop',
        lapM: 1200,
        climbM: 30,
        source: 'compiled',
        maxHeightM: 12,
      },
    ],
    maxClimbM: 40,
    maxHeightM: 12,
  });
  expect(ringIndex([])).toEqual({ courses: [], maxClimbM: 0, maxHeightM: 0 });
});
it('returns generated route rings for uncompiled ids while preserving shipped roads', () => {
  expect(ringFor('ridge', { ridge: { ...ring, source: 'route' } })).toEqual({
    ...ring,
    source: 'route',
  });
  expect(ringFor('winters', { winters: ring }).lapM).not.toBe(1200);
  expect(ringFor('pescadero')).toEqual(saved);
  expect(() => ringFor('missing', {})).toThrow(/unknown course/);
  expect(() => ringFor('constructor', {})).toThrow(/unknown course/);
});
it('writes routed rings and a complete index; protects legacy/compiled rings, supports force and refresh', () => {
  const files: Record<string, string> = {
    'ridge/route.gpx': gpx,
    'ridge/recipe.json': JSON.stringify({ name: 'Ridge', shape: 'point-to-point' }),
    'bay/out/ring.json': JSON.stringify(ring),
    'bay/course.json': JSON.stringify({ event: { name: 'Bay' } }),
    'empty/course.json': '{}',
  };
  const io = {
    ids: () => ['ridge', 'empty', 'bay'],
    read: (p: string) => files[p],
    write: (p: string, value: string) => {
      files[p] = value;
    },
  };
  const before = files['bay/out/ring.json'];
  const lines = runRings(['--all', '--index'], io);
  expect(lines).toHaveLength(3);
  expect(lines).toContain('empty skipped: no route.gpx or ring.json');
  expect(lines.join('\n')).toContain('ridge point-to-point 1.11 km 20 m route');
  expect(files['bay/out/ring.json']).toBe(before);
  expect(JSON.parse(files['rings.index.json']!).courses).toHaveLength(2);
  files['ridge/route.gpx'] = gpx.replace('20.0', '40.0');
  runRings(['ridge'], io);
  expect(JSON.parse(files['ridge/out/ring.json']!).climbM).toBeCloseTo(40);
  files['bay/route.gpx'] = gpx;
  runRings(['bay', '--force'], io);
  expect(JSON.parse(files['bay/out/ring.json']!).source).toBe('route');
  for (const args of [[], ['../outside'], ['--wat'], ['--all', 'ridge']])
    expect(() => runRings(args, io)).toThrow(/usage/);
  expect(() => runRings(['absent'], io)).toThrow(/route.gpx/);
});
