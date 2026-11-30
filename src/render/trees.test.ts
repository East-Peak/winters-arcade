import { describe, expect, it } from 'vitest';
import { MeshBuilder } from './meshBuilder';
import { addTree, TREE_SHAPES, treeJitter } from './trees';
import { TREE_KINDS, type TreeKind } from './sceneryZones';

function build(kind: TreeKind, scale = 1, yaw = 0, variant: 0 | 1 = 0) {
  const b = new MeshBuilder();
  addTree(b, kind, [0, 0, 0], scale, yaw, variant);
  const g = b.build();
  g.computeBoundingBox();
  const box = g.boundingBox!;
  return {
    tris: b.triangleCount,
    height: box.max.y - box.min.y,
    minY: box.min.y,
    wide: Math.max(box.max.x - box.min.x, box.max.z - box.min.z),
    g,
  };
}

describe('the tree shapes', () => {
  it.each(TREE_KINDS)('%s is 30 to 60 triangles', (kind) => {
    const { tris } = build(kind);
    expect(tris).toBeGreaterThanOrEqual(30);
    expect(tris).toBeLessThanOrEqual(60);
  });

  it.each(TREE_KINDS)('%s stands on the ground it is planted in', (kind) => {
    expect(build(kind).minY).toBeCloseTo(0, 6);
  });

  it.each(TREE_KINDS)('%s is the height its kind is, over the whole jitter range', (kind) => {
    const shape = TREE_SHAPES[kind];
    const lo = build(kind, shape.scale[0]).height;
    const hi = build(kind, shape.scale[1]).height;
    expect(lo).toBeGreaterThanOrEqual(shape.height[0] - 0.05);
    expect(hi).toBeLessThanOrEqual(shape.height[1] + 0.05);
  });

  it('keeps the orchard tree small and round, wider than a trunk and flattened', () => {
    const t = build('orchard', 1);
    expect(t.height).toBeGreaterThanOrEqual(5);
    expect(t.height).toBeLessThanOrEqual(6);
    expect(t.wide).toBeGreaterThan(t.height * 0.7);
  });

  it('makes the valley oak broad: wider than tall', () => {
    for (const s of TREE_SHAPES.valleyOak.scale) {
      const t = build('valleyOak', s);
      expect(t.wide).toBeGreaterThan(t.height);
    }
  });

  it('makes the creek and windbreak trees narrow columns', () => {
    for (const kind of ['riparian', 'windbreak'] as const) {
      const t = build(kind);
      expect(t.height).toBeGreaterThan(t.wide * 2.2);
    }
  });

  it('makes the foothill oak smaller than the valley oak', () => {
    expect(build('foothillOak', TREE_SHAPES.foothillOak.scale[1]).height).toBeLessThan(
      build('valleyOak', TREE_SHAPES.valleyOak.scale[0]).height,
    );
  });

  it.each(TREE_KINDS)('%s has a lighter top than underside, and two tints', (kind) => {
    const colorsOf = (v: 0 | 1): number[] => {
      const g = build(kind, 1, 0, v).g;
      return Array.from(g.getAttribute('color').array as Float32Array);
    };
    const luminance = (c: number[]): { top: number; low: number } => {
      const g = build(kind).g;
      const pos = g.getAttribute('position').array as Float32Array;
      let top = 0;
      let nt = 0;
      let low = 0;
      let nl = 0;
      g.computeBoundingBox();
      const mid = g.boundingBox!.max.y * 0.7;
      for (let i = 0; i < pos.length / 3; i++) {
        const y = pos[i * 3 + 1]!;
        // Skip the trunk: only the crown (above half the crown's own range) is compared.
        const l = c[i * 3]! * 0.3 + c[i * 3 + 1]! * 0.6 + c[i * 3 + 2]! * 0.1;
        if (y > mid) {
          top += l;
          nt++;
        } else if (y > mid * 0.5) {
          low += l;
          nl++;
        }
      }
      return { top: top / nt, low: low / nl };
    };
    const a = colorsOf(0);
    const b = colorsOf(1);
    expect(a).not.toEqual(b);
    const l = luminance(a);
    expect(l.top).toBeGreaterThan(l.low);
  });

  it.each(TREE_KINDS)('%s: the stated crown radius covers the leaves and not much more', (kind) => {
    const pos = build(kind).g.getAttribute('position').array as Float32Array;
    let half = 0;
    for (let i = 0; i < pos.length; i += 3) half = Math.max(half, Math.hypot(pos[i]!, pos[i + 2]!));
    const { crown } = TREE_SHAPES[kind];
    expect(crown).toBeGreaterThanOrEqual(half - 0.01);
    expect(crown).toBeLessThanOrEqual(half + 1);
  });

  it('is deterministic', () => {
    const a = Array.from(build('valleyOak', 1.2, 0.7).g.getAttribute('position').array);
    const b = Array.from(build('valleyOak', 1.2, 0.7).g.getAttribute('position').array);
    expect(a).toEqual(b);
  });

  it('jitters scale, yaw and tint deterministically, inside the kind range', () => {
    for (const kind of TREE_KINDS) {
      const seen = new Set<number>();
      for (let i = 0; i < 40; i++) {
        const j = treeJitter(kind, i, 3);
        expect(j).toEqual(treeJitter(kind, i, 3));
        const [lo, hi] = TREE_SHAPES[kind].scale;
        expect(j.scale).toBeGreaterThanOrEqual(lo);
        expect(j.scale).toBeLessThanOrEqual(hi);
        expect(j.yaw).toBeGreaterThanOrEqual(0);
        expect(j.yaw).toBeLessThan(Math.PI * 2);
        seen.add(Math.round(j.scale * 1000));
      }
      expect(seen.size).toBeGreaterThan(20);
    }
  });
});
