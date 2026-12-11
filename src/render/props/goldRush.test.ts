import { expect, it } from 'vitest';
import { PROP_LIBRARY } from './index';
import { PropBuilder } from './propKit';
import { boundsOf, countColor } from './propHarness';
import { HILL_TOWN_SIZES } from './hillTownSizes';

it.each([
  'hillTownFirehouse',
  'hillTownLamp',
  'goldPanning',
  'goldOreCart',
  'goldWagon',
  'goldMule',
  'goldMine',
  'goldProspector',
])('%s has bounded, finite untextured geometry in the existing batches', (id) => {
  const prop = PROP_LIBRARY.find((p) => p.id === id);
  expect(prop, id).toBeDefined();
  const b = new PropBuilder();
  prop!.build(b);
  const g = b.build();
  const box = boundsOf(b);
  const size = HILL_TOWN_SIZES[id]!;
  expect(box.min.y).toBeGreaterThanOrEqual(-0.01);
  expect(Math.max(Math.abs(box.min.x), Math.abs(box.max.x))).toBeLessThanOrEqual(
    size[0] / 2 + 0.01,
  );
  expect(Math.max(Math.abs(box.min.z), Math.abs(box.max.z))).toBeLessThanOrEqual(
    size[2] / 2 + 0.01,
  );
  expect(box.max.y).toBeLessThanOrEqual(size[1] + 0.01);
  expect(b.triangleCount).toBeLessThanOrEqual(prop!.budget);
  expect(g.getAttribute('uv')).toBeUndefined();
  expect(Array.from(g.getAttribute('position').array).every(Number.isFinite)).toBe(true);
});
it('makes gold visible in the panning scene and reuses three people figures', () => {
  const b = new PropBuilder();
  PROP_LIBRARY.find((p) => p.id === 'goldPanning')!.build(b);
  expect(b.figures).toHaveLength(3);
  expect(b.figures.every((f) => f.tag === 'people')).toBe(true);
  expect(countColor(b, 0xffc83d)).toBeGreaterThan(30);
  expect(countColor(b, 0x408eae)).toBeGreaterThan(10);
});
it('keeps a waving pickaxe attached to its hand throughout the reaction', async () => {
  const { goldFigure } = await import('./goldPeople');
  const { posedAt } = await import('./motionKit');
  const g = goldFigure('pick');
  const motion = g.getAttribute('motion'),
    turn = g.getAttribute('motionTurn');
  expect(turn).toBeDefined();
  const moving = Array.from({ length: turn.count }, (_, i) => i).filter(
    (i) => Math.abs(turn.getZ(i)) > 0.1,
  );
  expect(moving.length).toBeGreaterThan(50);
  const p = posedAt(g, 0),
    q = posedAt(g, 1);
  expect(Array.from(q).every(Number.isFinite)).toBe(true);
  for (const i of moving) {
    const radius = (a: Float32Array) =>
      Math.hypot(
        a[i * 3]! - motion.getX(i),
        a[i * 3 + 1]! - motion.getY(i),
        a[i * 3 + 2]! - motion.getZ(i),
      );
    expect(radius(q)).toBeCloseTo(radius(p), 5);
  }
});
it('draws only gold and black overhead pennants in the existing flat batch', async () => {
  const { goldBunting } = await import('./goldBunting');
  const b = new PropBuilder();
  goldBunting(b, 7);
  expect(b.figures).toHaveLength(0);
  expect(countColor(b, 0xffc83d)).toBeGreaterThan(20);
  expect(boundsOf(b).min.y).toBeGreaterThan(4);
});
it('keeps the wagon canvas outward-facing so its roof is visible', async () => {
  const { verticesOfColor } = await import('./propHarness');
  const b = new PropBuilder();
  PROP_LIBRARY.find((p) => p.id === 'goldWagon')!.build(b);
  const ids = verticesOfColor(b, 0xf1e2bc),
    n = b.build().getAttribute('normal');
  expect(ids.length).toBeGreaterThan(20);
  for (const i of ids) expect(n.getY(i)).toBeGreaterThan(0);
});
it('preserves cord area when placing the bunting across the actual road', async () => {
  const { goldFinishBunting } = await import('./goldBunting');
  const { loadWidthTrack } = await import('../../courseDraft/widthFiles');
  const track = loadWidthTrack(new URL('../../../courses-src/nevada-city/', import.meta.url));
  const b = new PropBuilder();
  goldFinishBunting(b, track, track.length);
  const normal = b.build().getAttribute('normal');
  for (let i = 0; i < normal.count; i++)
    expect(Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i))).toBeGreaterThan(0.99);
});

it('uses bright shirts, broad hats and beards on both prospector poses', async () => {
  const { goldPerson } = await import('./goldPeople');
  for (const role of ['pick', 'pan'] as const) {
    const b = new PropBuilder();
    goldPerson(b, role);
    const colors = b.build().getAttribute('color');
    const shirt = Array.from({ length: colors.count }, (_, i) => i).filter((i) =>
      role === 'pick'
        ? colors.getZ(i) > colors.getX(i) * 1.5 && colors.getZ(i) > colors.getY(i) * 1.2
        : colors.getX(i) > colors.getY(i) * 1.5 && colors.getX(i) > colors.getZ(i) * 1.5,
    );
    expect(shirt.length).toBeGreaterThan(30);
    expect(countColor(b, 0x8b8982)).toBeGreaterThan(15);
    expect(boundsOf(b).max.x - boundsOf(b).min.x).toBeGreaterThan(1.2);
  }
});
