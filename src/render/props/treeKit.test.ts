import { describe, expect, it } from 'vitest';
import { TREE_SHAPES } from '../trees';
import { NEAR_TREE_REACH } from '../props';
import { readFileSync } from 'node:fs';
import { treeDistantLump, treeLump } from './treeKit';

const KINDS = [
  'valleyOak',
  'foothillOak',
  'orchard',
  'almond',
  'grayPine',
  'riparian',
  'windbreak',
  'silverSnag',
  'burntSnag',
] as const;
const geometry = (kind: (typeof KINDS)[number], near: boolean) => {
  const g = treeLump(kind, 0, 1, near).build();
  g.computeBoundingBox();
  return g;
};
const tris = (g: { getIndex(): { count: number } | null }): number => g.getIndex()!.count / 3;

describe('the trees along the road', () => {
  it('are 250 to 700 triangles near (the dead snags fewer) and about half that or less far', () => {
    for (const kind of KINDS) {
      const near = tris(geometry(kind, true));
      const far = tris(geometry(kind, false));
      expect(near, kind).toBeGreaterThanOrEqual(kind.endsWith('Snag') ? 150 : 250);
      expect(near, kind).toBeLessThanOrEqual(700);
      // The far tree is the same tree as soft 8-sided, 4-ring blobs: 60 to about 280 triangles.
      expect(far, kind).toBeGreaterThanOrEqual(60);
      expect(far, kind).toBeLessThanOrEqual(280);
    }
  });

  it("stand on the ground, and are about their kind's own height", () => {
    for (const kind of KINDS) {
      const box = geometry(kind, true).boundingBox!;
      expect(Math.abs(box.min.y), kind).toBeLessThan(0.1);
      const [lo, hi] = TREE_SHAPES[kind].height;
      // The shape's nominal height is at scale 1.
      expect(box.max.y, kind).toBeGreaterThan(lo * 0.6);
      expect(box.max.y, kind).toBeLessThan(hi * 1.25);
    }
  });

  it('keep each kind recognizably different: the oak wide, the cottonwood and the windbreak tall and narrow', () => {
    const aspect = (kind: (typeof KINDS)[number]): number => {
      const b = geometry(kind, true).boundingBox!;
      // The crown only: not the shadow disc, which reaches wider than any crown.
      return (b.max.x - b.min.x) / b.max.y;
    };
    expect(aspect('valleyOak')).toBeGreaterThan(1.0);
    expect(aspect('foothillOak')).toBeGreaterThan(0.8);
    expect(aspect('riparian')).toBeLessThan(aspect('valleyOak') * 0.6);
    expect(aspect('windbreak')).toBeLessThan(aspect('valleyOak') * 0.55);
    const all = KINDS.map((k) => aspect(k).toFixed(2));
    expect(new Set(all).size).toBeGreaterThanOrEqual(6);
  });

  it('are one tree near and far: the same size and shape, the same colours', () => {
    for (const kind of KINDS) {
      const [n, f] = [geometry(kind, true).boundingBox!, geometry(kind, false).boundingBox!];
      for (const axis of ['x', 'y', 'z'] as const) {
        const [wn, wf] = [n.max[axis] - n.min[axis], f.max[axis] - f.min[axis]];
        expect(Math.abs(wn - wf) / Math.max(wn, wf, 0.5), `${kind} ${axis}`).toBeLessThan(0.18);
      }
      // Colours: the darkest and the lightest of the far tree are those of the near one (same tint, same ramp).
      const range = (near: boolean): number[] => {
        const c = treeLump(kind, 0, 1, near).build().getAttribute('color');
        let [lo, hi] = [3, 0];
        for (let i = 0; i < c.count; i++) {
          const l = c.getX(i) + c.getY(i) + c.getZ(i);
          lo = Math.min(lo, l);
          hi = Math.max(hi, l);
        }
        return [lo, hi];
      };
      const [rn, rf] = [range(true), range(false)];
      expect(Math.abs(rn[0]! - rf[0]!), `${kind} dark`).toBeLessThan(0.2);
      expect(Math.abs(rn[1]! - rf[1]!), `${kind} light`).toBeLessThan(0.2);
    }
  });

  it('are different from tree to tree of one kind (the seed moves the clumps), and whitewash the orchard trunk', () => {
    const a = Array.from(treeLump('valleyOak', 0, 1, true).build().getAttribute('position').array);
    const b = Array.from(treeLump('valleyOak', 0, 2, true).build().getAttribute('position').array);
    expect(a).not.toEqual(b);
    const orchard = treeLump('orchard', 0, 1, true).build().getAttribute('color');
    let pale = 0;
    for (let i = 0; i < orchard.count; i++)
      if (orchard.getX(i) > 0.7 && orchard.getY(i) > 0.7) pale++;
    expect(pale).toBeGreaterThan(5);
    // The wash is a clean band: its colours stop at one height, none of it above 0.8 m.
    const pos = treeLump('orchard', 0, 1, true).build().getAttribute('position');
    const col = treeLump('orchard', 0, 1, true).build().getAttribute('color');
    for (let i = 0; i < col.count; i++) {
      if (col.getX(i) > 0.78 && col.getY(i) > 0.74 && col.getZ(i) > 0.6)
        expect(pos.getY(i)).toBeLessThan(0.8);
    }
  });

  it('give the orchard its near model only on its first rows', () => {
    expect(NEAR_TREE_REACH.orchard).toBeLessThan(NEAR_TREE_REACH.valleyOak!);
    expect(NEAR_TREE_REACH.orchard).toBeLessThanOrEqual(25);
  });
});

describe('every tree placement', () => {
  const kinds = Object.keys(TREE_SHAPES) as (keyof typeof TREE_SHAPES)[];

  it('resolves to a treeKit model, in all three distances (no flat-cone tree is left)', () => {
    for (const kind of kinds) {
      for (const lump of [
        treeLump(kind, 0, 1, true),
        treeLump(kind, 1, 1, false),
        treeDistantLump(kind, 0, 1),
      ]) {
        expect(lump.build().getIndex()!.count, kind).toBeGreaterThan(0);
      }
    }
  });

  it('is planted through the kit alone: the planter never reaches for the old flat addTree', () => {
    const source = readFileSync(new URL('../props.ts', import.meta.url), 'utf8');
    expect(source).not.toMatch(/\baddTree\(/);
  });
});
