import { describe, expect, it } from 'vitest';
import { MeshBuilder } from './meshBuilder';
import { addTree, TREE_SHAPES, treeJitter } from './trees';
import { TREE_KINDS, type TreeKind } from './sceneryZones';

function build(
  kind: TreeKind,
  scale = 1,
  yaw = 0,
  variant: 0 | 1 = 0,
  stretch?: { width: number; height: number },
) {
  const b = new MeshBuilder();
  addTree(b, kind, [0, 0, 0], scale, yaw, variant, stretch);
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
  /** Triangle budget by kind: round crowns have three rings now, the oaks pay with up to 80. */
  const BUDGET: Record<TreeKind, [number, number]> = {
    sierraConifer: [40, 80],
    orchard: [30, 60],
    almond: [30, 60],
    valleyOak: [30, 80],
    foothillOak: [30, 80],
    grayPine: [30, 60],
    redwood: [30, 80],
    riparian: [30, 60],
    windbreak: [30, 60],
    silverSnag: [8, 30],
    burntSnag: [8, 30],
    scrub: [8, 16],
  };
  it.each(TREE_KINDS)('%s is inside its triangle budget', (kind) => {
    const { tris } = build(kind);
    expect(tris).toBeGreaterThanOrEqual(BUDGET[kind][0]);
    expect(tris).toBeLessThanOrEqual(BUDGET[kind][1]);
  });

  it.each(['orchard', 'almond', 'valleyOak', 'foothillOak'] as const)(
    '%s has three rings: more triangles than the two-ring crown had',
    (kind) => {
      expect(build(kind).tris).toBeGreaterThanOrEqual(46);
    },
  );

  it.each(['orchard', 'almond', 'valleyOak', 'foothillOak'] as const)(
    '%s is a lit ball: only the lower third of the crown is shaded',
    (kind) => {
      const t = build(kind);
      const pos = t.g.getAttribute('position');
      const col = t.g.getAttribute('color');
      const lum = (i: number): number => col.getX(i) * 0.3 + col.getY(i) * 0.6 + col.getZ(i) * 0.1;
      // Crown vertices only: above the trunk's apex height.
      const ys: number[] = [];
      for (let i = 0; i < pos.count; i++) ys.push(pos.getY(i));
      const top = Math.max(...ys);
      const upper: number[] = [];
      const lower: number[] = [];
      for (let i = 0; i < pos.count; i++) {
        const y = pos.getY(i);
        if (y > top * 0.82) upper.push(lum(i));
        else if (y > top * 0.5 && y < top * 0.6) lower.push(lum(i));
      }
      expect(upper.length).toBeGreaterThan(0);
      const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;
      const spread = Math.max(...upper) - Math.min(...upper);
      expect(spread).toBeLessThan(0.02);
      if (lower.length > 0) expect(mean(upper)).toBeGreaterThan(mean(lower));
    },
  );

  it('rounds the riparian top instead of pointing it', () => {
    const t = build('riparian');
    const pos = t.g.getAttribute('position');
    let widest = 0;
    let nearTop = 0;
    const top = t.height;
    for (let i = 0; i < pos.count; i++) {
      const r = Math.hypot(pos.getX(i), pos.getZ(i));
      widest = Math.max(widest, r);
      if (pos.getY(i) > top * 0.86 && pos.getY(i) < top * 0.97) nearTop = Math.max(nearTop, r);
    }
    expect(nearTop).toBeGreaterThan(widest * 0.45);
  });

  it('stretches a tree wide and tall independently', () => {
    const plain = build('orchard', 1);
    const walnut = build('orchard', 1, 0, 0, { width: 1.3, height: 1.9 });
    expect(walnut.height).toBeCloseTo(plain.height * 1.9, 1);
    expect(walnut.wide).toBeCloseTo(plain.wide * 1.3, 1);
  });

  it('has snags: bare, thin, silver or burnt, and scrub: a low dark mound', () => {
    expect(build('silverSnag').height).toBeGreaterThan(6);
    expect(build('burntSnag').height).toBeGreaterThan(4.5);
    expect(build('scrub').height).toBeLessThan(1.6);
    // Across its jitter range a mound is 0.9 to 1.4 m.
    const lo = TREE_SHAPES.scrub.scale[0];
    const hi = TREE_SHAPES.scrub.scale[1];
    expect(build('scrub', lo).height).toBeGreaterThanOrEqual(0.9);
    expect(build('scrub', hi).height).toBeLessThanOrEqual(1.41);
    expect(build('scrub').wide).toBeGreaterThan(build('scrub').height * 1.8);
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

  it.each(TREE_KINDS.filter((k) => !k.endsWith('Snag')))(
    '%s has a lighter top than underside, and two tints',
    (kind) => {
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
    },
  );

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
