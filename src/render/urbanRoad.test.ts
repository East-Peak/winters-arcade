import { readFileSync } from 'node:fs';
import { Mesh } from 'three';
import { expect, it } from 'vitest';
import { buildCompiledCourse } from '../track/courses/compiled';
import { registerCourseLook } from './defaultLook';
import { buildRoad } from './roadMesh';
import { toWorld } from '../track/query';

it('replaces the rural shoulder with a 15 cm curb and concrete apron on both sides', () => {
  const id = 'cats-hill-classic';
  const read = (file: string) =>
    JSON.parse(readFileSync(`courses-src/${id}/out/${file}.json`, 'utf8'));
  const track = buildCompiledCourse(id, read('game'), read('road')).build(1);
  registerCourseLook(id, read('look'));
  const road = buildRoad(track, []);
  const key = (x: number, y: number, z: number) => [x, y, z].map((v) => v.toFixed(2)).join(',');
  const vertices = new Set<string>();
  for (const child of road.children) {
    if (!child.name.startsWith('asphalt-')) continue;
    const pos = (child as Mesh).geometry.getAttribute('position');
    for (let i = 0; i < pos.count; i++) vertices.add(key(pos.getX(i), pos.getY(i), pos.getZ(i)));
  }
  for (const side of [-1, 1])
    for (const lateral of [3.5, 8]) {
      const p = toWorld(track, track.step * 20, side * lateral);
      expect(vertices.has(key(p.x, p.y + 0.15, p.z))).toBe(true);
      expect(vertices.has(key(p.x, p.y - 0.9, p.z))).toBe(false);
    }
});

it('tapers inside sidewalks before they cross the center of a tight turn', async () => {
  const { sidewalkOuter } = await import('./urbanPlan');
  const id = 'cats-hill-classic';
  const read = (file: string) =>
    JSON.parse(readFileSync(`courses-src/${id}/out/${file}.json`, 'utf8'));
  const track = buildCompiledCourse(id, read('game'), read('road')).build(1);
  const tight = track.samples.reduce((a, b) =>
    Math.abs(a.curvature) > Math.abs(b.curvature) ? a : b,
  );
  const width = sidewalkOuter(track, tight.s, Math.sign(tight.curvature));
  expect(width).toBeLessThan(1 / Math.abs(tight.curvature));
  expect(width).toBeGreaterThanOrEqual(3.5);
  expect(sidewalkOuter(track, track.step * 20, -1)).toBe(8);
});

it('faces both vertical curbs toward the riders', () => {
  const id = 'cats-hill-classic';
  const read = (file: string) =>
    JSON.parse(readFileSync(`courses-src/${id}/out/${file}.json`, 'utf8'));
  const track = buildCompiledCourse(id, read('game'), read('road')).build(1);
  registerCourseLook(id, read('look'));
  const road = buildRoad(track, []);
  const p = toWorld(track, 0, 0);
  const first = road.children.find((c) => c.name === 'asphalt-0') as Mesh;
  const pos = first.geometry.getAttribute('position');
  // Asphalt first (6 vertices), then each side's curb, apron, outer riser (18 vertices).
  for (const [start, side] of [
    [6, -1],
    [24, 1],
  ]) {
    const ax = pos.getX(start! + 1) - pos.getX(start!),
      az = pos.getZ(start! + 1) - pos.getZ(start!);
    const ay = pos.getY(start! + 1) - pos.getY(start!);
    const bx = pos.getX(start! + 2) - pos.getX(start!),
      bz = pos.getZ(start! + 2) - pos.getZ(start!);
    const by = pos.getY(start! + 2) - pos.getY(start!);
    expect(
      (ay * bz - az * by) * -side! * Math.cos(p.heading) +
        (ax * by - ay * bx) * -side! * Math.sin(p.heading),
    ).toBeGreaterThan(0);
  }
});
