import { readFileSync } from 'node:fs';
import { Color, Mesh } from 'three';
import { expect, it } from 'vitest';
import { buildCompiledCourse } from '../track/courses/compiled';
import { buildRoad } from './roadMesh';
import { MeshBuilder } from './meshBuilder';
import { dressRoad, surfaceColor } from './dressingRoad';

it('chooses render-only slab versus asphalt tint by reference stretch, opt-in only', () => {
  expect(surfaceColor('cats-hill-classic', 100)).toBe(0xb9b7ad);
  expect(surfaceColor('cats-hill-classic', 600)).toBe(0x45484a);
  expect(surfaceColor('watsonville', 100)).toBeUndefined();
});
it('draws concrete color and joints in the actual road mesh without moving its vertices', () => {
  const read = (name: string) =>
    JSON.parse(readFileSync(`courses-src/cats-hill-classic/out/${name}.json`, 'utf8'));
  const track = buildCompiledCourse('cats-hill-classic', read('game'), read('road')).build(1);
  const before = JSON.stringify(track);
  const road = buildRoad(track, []);
  const first = road.children.find((p) => p.name === 'asphalt-0') as Mesh;
  const colors = first.geometry.getAttribute('color');
  const target = new Color(0xb9b7ad);
  expect(colors.getX(0)).toBeCloseTo(target.r, 5);
  expect(colors.getY(0)).toBeCloseTo(target.g, 5);
  const paint = road.children.find((p) => p.name === 'paint-0') as Mesh;
  expect(paint.geometry.getAttribute('position').count).toBeGreaterThan(800);
  expect(JSON.stringify(track)).toBe(before);
  road.traverse((o) => {
    if (o instanceof Mesh) o.geometry.dispose();
  });
});

it('faces utility covers and joints upward toward the camera', () => {
  const read = (name: string) =>
    JSON.parse(readFileSync(`courses-src/cats-hill-classic/out/${name}.json`, 'utf8'));
  const track = buildCompiledCourse('cats-hill-classic', read('game'), read('road')).build(1);
  const b = new MeshBuilder();
  dressRoad(b, track, 90, 92);
  const g = b.build(),
    normals = g.getAttribute('normal');
  for (let i = 0; i < normals.count; i++) expect(normals.getY(i)).toBeGreaterThan(0.9);
  g.dispose();
});

it('honors independent left/right surface corrections in the road mesh and markings', async () => {
  const dressing = await import('./courseDressing');
  const { vi } = await import('vitest');
  const original = dressing.dressingFor('cats-hill-classic')!;
  const spy = vi.spyOn(dressing, 'dressingFor').mockReturnValue({
    ...original,
    stretches: original.stretches.map((s) => ({
      ...s,
      surface: s.side === 1 ? 'asphalt' : 'concrete',
    })),
  });
  try {
    expect(surfaceColor('cats-hill-classic', 100, 1)).toBe(0x45484a);
    const read = (name: string) =>
      JSON.parse(readFileSync(`courses-src/cats-hill-classic/out/${name}.json`, 'utf8'));
    const track = buildCompiledCourse('cats-hill-classic', read('game'), read('road')).build(1);
    const road = buildRoad(track, []);
    const colors = (
      road.children.find((p) => p.name === 'asphalt-0') as Mesh
    ).geometry.getAttribute('color');
    expect(colors.getX(6)).toBeCloseTo(new Color(0x45484a).r, 5);
    road.traverse((o) => {
      if (o instanceof Mesh) o.geometry.dispose();
    });
    const b = new MeshBuilder();
    dressRoad(b, track, 90, 92);
    expect(b.triangleCount).toBe(2); // half-road transverse joint, no right-side utility cover
  } finally {
    spy.mockRestore();
  }
});
