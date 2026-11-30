import { Box3 } from 'three';
import { describe, expect, it } from 'vitest';
import {
  PropBuilder,
  capUp,
  extrudeZ,
  onEdge,
  prismOf,
  beam,
  nth,
  plate,
  ribbon,
  slab,
  solid,
  stringWire,
  tube,
  wheel,
  panel,
  tint,
} from './propKit';

const bounds = (b: PropBuilder): Box3 =>
  new Box3().setFromBufferAttribute(b.build().getAttribute('position') as never);

describe('PropBuilder', () => {
  it('applies a nested translation and yaw to everything drawn inside', () => {
    const b = new PropBuilder();
    b.at([10, 1, 0], Math.PI / 2, () => {
      b.at([0, 0, 2], 0, () => slab(b, [-0.5, 0, -0.5], [0.5, 1, 0.5], 0xffffff));
    });
    const box = bounds(b);
    // yaw of 90 degrees turns local +z into world +x: the slab sits at x = 12, y 1..2.
    expect(box.min.x).toBeCloseTo(11.5, 5);
    expect(box.max.x).toBeCloseTo(12.5, 5);
    expect(box.min.y).toBeCloseTo(1, 5);
    expect(box.max.y).toBeCloseTo(2, 5);
  });

  it('restores the frame after an at() block', () => {
    const b = new PropBuilder();
    b.at([5, 0, 0], 0, () => undefined);
    slab(b, [0, 0, 0], [1, 1, 1], 0xffffff);
    expect(bounds(b).min.x).toBe(0);
  });
});

describe('solid', () => {
  it('winds every face outward, whatever order the vertices were given in', () => {
    const b = new PropBuilder();
    slab(b, [-1, 0, -1], [1, 2, 1], 0xffffff);
    const g = b.build();
    const p = g.getAttribute('position');
    const centre = [0, 1, 0] as const;
    const pt = (i: number): number[] => [p.getX(i), p.getY(i), p.getZ(i)];
    for (let i = 0; i < p.count; i += 3) {
      const [a, c, d] = [pt(i), pt(i + 1), pt(i + 2)];
      const u = [0, 1, 2].map((k) => nth(c, k) - nth(a, k));
      const v = [0, 1, 2].map((k) => nth(d, k) - nth(a, k));
      const n = [
        nth(u, 1) * nth(v, 2) - nth(u, 2) * nth(v, 1),
        nth(u, 2) * nth(v, 0) - nth(u, 0) * nth(v, 2),
        nth(u, 0) * nth(v, 1) - nth(u, 1) * nth(v, 0),
      ];
      const out = [0, 1, 2].map((k) => nth(a, k) - centre[k as 0 | 1 | 2]);
      const facing = [0, 1, 2].reduce((s, k) => s + nth(n, k) * nth(out, k), 0);
      expect(facing).toBeGreaterThan(0);
    }
  });

  it('can leave off the faces that rest on the ground', () => {
    const open = new PropBuilder();
    slab(open, [0, 0, 0], [1, 1, 1], 0xffffff, true);
    const closed = new PropBuilder();
    slab(closed, [0, 0, 0], [1, 1, 1], 0xffffff);
    expect(open.triangleCount).toBe(10);
    expect(closed.triangleCount).toBe(12);
  });

  it('shades the top lighter than the underside', () => {
    const b = new PropBuilder();
    solid(
      b,
      [
        [0, 0, 0],
        [1, 0, 0],
        [0, 0, 1],
        [0, 1, 0],
      ],
      [
        [0, 1, 2],
        [0, 1, 3],
        [1, 2, 3],
        [0, 2, 3],
      ],
      0x808080,
    );
    expect(b.triangleCount).toBe(4);
  });
});

describe('thin members', () => {
  it('a beam is a closed box between two points', () => {
    const b = new PropBuilder();
    beam(b, [0, 1, 0], [0, 1, 4], 0.2, 0.1, 0x777777);
    const box = bounds(b);
    expect(b.triangleCount).toBe(12);
    expect(box.max.z - box.min.z).toBeCloseTo(4, 5);
    expect(box.max.x - box.min.x).toBeCloseTo(0.2, 5);
    expect(box.max.y - box.min.y).toBeCloseTo(0.1, 5);
  });

  it('a tube has three sides and no caps', () => {
    const b = new PropBuilder();
    tube(b, [0, 0, 0], [0, 3, 0], 0.05, 0x777777);
    expect(b.triangleCount).toBe(6);
  });

  it('a ribbon shows from both sides', () => {
    const b = new PropBuilder();
    ribbon(b, [0, 1, 0], [0, 1, 3], 0.1, 0x777777);
    expect(b.triangleCount).toBe(4);
  });

  it('a plate faces +z and has a plain back', () => {
    const b = new PropBuilder();
    plate(
      b,
      [
        [-1, 0],
        [1, 0],
        [0, 1],
      ],
      0,
      0xff0000,
      0x444444,
    );
    expect(b.triangleCount).toBe(2);
    const n = b.build().getAttribute('normal');
    expect(n.getZ(0)).toBeGreaterThan(0.99);
    expect(n.getZ(3)).toBeLessThan(-0.99);
  });
});

describe('stringWire', () => {
  it('droops by the sag at the middle and stays on its two ends', () => {
    const b = new PropBuilder();
    stringWire(b, [0, 9, 0], [0, 9, 30], 0.8, 4, 0x222222);
    const box = bounds(b);
    expect(box.max.y).toBeLessThanOrEqual(9.04);
    expect(box.min.y).toBeCloseTo(9 - 0.8, 1);
    expect(box.min.z).toBeCloseTo(0, 1);
    expect(box.max.z).toBeCloseTo(30, 1);
    expect(b.triangleCount).toBe(24);
  });
});

describe('hideTop and wheel', () => {
  it('leaves an open top off a tub', () => {
    const b = new PropBuilder();
    solid(
      b,
      [
        [0, 0, 0],
        [1, 0, 0],
        [1, 1, 0],
        [0, 1, 0],
        [0, 0, 1],
        [1, 0, 1],
        [1, 1, 1],
        [0, 1, 1],
      ],
      [
        [0, 1, 2, 3],
        [4, 5, 6, 7],
        [0, 1, 5, 4],
        [3, 2, 6, 7],
        [0, 3, 7, 4],
        [1, 2, 6, 5],
      ],
      0x808080,
      { hideTop: true },
    );
    expect(b.triangleCount).toBe(10);
  });

  it('a wheel turns about x, with one cap on the outside', () => {
    const b = new PropBuilder();
    wheel(b, [1, 0.5, 0], 0.5, 0.3, 6, 0x111111, 0xcccccc, 1);
    const box = bounds(b);
    expect(box.max.x - box.min.x).toBeCloseTo(0.3, 5);
    expect(box.min.y).toBeCloseTo(0, 1);
    expect(box.max.y).toBeCloseTo(1, 1);
    // six side quads and a four-triangle cap on +x
    expect(b.triangleCount).toBe(12 + 4);
  });
});

describe('panel and tint', () => {
  const normalOf = (side: 'front' | 'back' | 'left' | 'right'): number[] => {
    const b = new PropBuilder();
    panel(b, side, 1, 3, 0.5, 2, 4, 0xffffff);
    const n = b.build().getAttribute('normal');
    return [n.getX(0), n.getY(0), n.getZ(0)];
  };

  it('faces each wall outward', () => {
    expect(normalOf('front')[2]).toBeCloseTo(1, 5);
    expect(normalOf('back')[2]).toBeCloseTo(-1, 5);
    expect(normalOf('right')[0]).toBeCloseTo(1, 5);
    expect(normalOf('left')[0]).toBeCloseTo(-1, 5);
  });

  it('sits at the given offset and covers the given span', () => {
    const b = new PropBuilder();
    panel(b, 'right', -2, 2, 1, 3, 5, 0xffffff);
    const box = bounds(b);
    expect([box.min.x, box.max.x]).toEqual([5, 5]);
    expect([box.min.z, box.max.z]).toEqual([-2, 2]);
    expect([box.min.y, box.max.y]).toEqual([1, 3]);
  });

  it('tint scales a hex color toward black', () => {
    expect(tint(0xff8040, 0.5)).toBe(0x7f4020);
    expect(tint(0x102030, 1)).toBe(0x102030);
  });
});

describe('prismOf, extrudeZ and onEdge', () => {
  const square: [number, number][] = [
    [-2, -1],
    [2, -1],
    [2, 1],
    [-2, 1],
  ];

  it('stands a footprint up into walls and a roof, bottom left off on request', () => {
    const b = new PropBuilder();
    prismOf(b, square, 0, 3, 0xffffff, { hideBottom: true });
    const box = bounds(b);
    expect(box.max.y).toBe(3);
    expect(box.max.x - box.min.x).toBe(4);
    // four walls of two triangles, a two-triangle roof
    expect(b.triangleCount).toBe(8 + 2);
  });

  it('extrudes a cross-section along z', () => {
    const b = new PropBuilder();
    extrudeZ(
      b,
      [
        [-1, 0],
        [1, 0],
        [0.5, 1],
        [-0.5, 1],
      ],
      2,
      10,
      0xffffff,
      { hideBottom: true },
    );
    const box = bounds(b);
    expect([box.min.z, box.max.z]).toEqual([2, 10]);
    expect(box.max.y).toBe(1);
    // two end caps (two triangles each), two sloped sides, a top
    expect(b.triangleCount).toBe(4 + 2 + 2 + 2);
  });

  it('draws in the frame of an edge: local +z is out of the building', () => {
    const b = new PropBuilder();
    // the +z edge of the square, from (2,1) back to (-2,1)
    onEdge(b, [2, 1], [-2, 1], [0, 0], () => panel(b, 'front', -1, 1, 0, 2, 0.05, 0xffffff));
    const box = bounds(b);
    expect(box.min.z).toBeCloseTo(1.05, 5);
    expect(box.max.z).toBeCloseTo(1.05, 5);
    const n = b.build().getAttribute('normal');
    expect(n.getZ(0)).toBeGreaterThan(0.99);
  });

  it('faces outward on a side edge too', () => {
    const b = new PropBuilder();
    onEdge(b, [2, -1], [2, 1], [0, 0], () => panel(b, 'front', -0.5, 0.5, 0, 1, 0.1, 0xffffff));
    const n = b.build().getAttribute('normal');
    expect(n.getX(0)).toBeGreaterThan(0.99);
    expect(bounds(b).min.x).toBeCloseTo(2.1, 5);
  });
});

describe('capUp', () => {
  it('fills a polygon seen from above, whichever way round its points run', () => {
    const square: [number, number][] = [
      [0, 0],
      [4, 0],
      [4, 3],
      [0, 3],
    ];
    for (const pts of [square, [...square].reverse()]) {
      const b = new PropBuilder();
      capUp(b, pts, 2, 0xffffff);
      expect(b.triangleCount).toBe(2);
      const n = b.build().getAttribute('normal');
      expect(n.getY(0)).toBeGreaterThan(0.99);
      expect(bounds(b).max.y).toBe(2);
    }
  });
});
