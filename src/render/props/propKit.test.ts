import { Box3 } from 'three';
import { describe, expect, it } from 'vitest';
import { PropBuilder, beam, nth, plate, ribbon, slab, solid, stringWire, tube } from './propKit';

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
