import { describe, expect, it } from 'vitest';
import { TREE_SHAPES } from '../trees';
import { NEAR_TREE_REACH } from '../props';
import { treeLump } from './treeKit';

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
  it('are 250 to 700 triangles near (the dead snags fewer) and a small fraction of that far', () => {
    for (const kind of KINDS) {
      const near = tris(geometry(kind, true));
      const far = tris(geometry(kind, false));
      expect(near, kind).toBeGreaterThanOrEqual(kind.endsWith('Snag') ? 80 : 250);
      expect(near, kind).toBeLessThanOrEqual(700);
      expect(far, kind).toBeLessThanOrEqual(near / 2.5);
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

  it('are different from tree to tree of one kind (the seed moves the clumps), and whitewash the orchard trunk', () => {
    const a = Array.from(treeLump('valleyOak', 0, 1, true).build().getAttribute('position').array);
    const b = Array.from(treeLump('valleyOak', 0, 2, true).build().getAttribute('position').array);
    expect(a).not.toEqual(b);
    const orchard = treeLump('orchard', 0, 1, true).build().getAttribute('color');
    let pale = 0;
    for (let i = 0; i < orchard.count; i++)
      if (orchard.getX(i) > 0.7 && orchard.getY(i) > 0.7) pale++;
    expect(pale).toBeGreaterThan(5);
  });

  it('give the orchard its near model only on its first rows', () => {
    expect(NEAR_TREE_REACH.orchard).toBeLessThan(NEAR_TREE_REACH.valleyOak!);
    expect(NEAR_TREE_REACH.orchard).toBeLessThanOrEqual(15);
  });
});
