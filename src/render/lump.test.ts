import { describe, expect, it } from 'vitest';
import { Lump, type Ring } from './lump';

describe('Lump.loft with a custom ring shape', () => {
  const ring = (z: number, shape?: Ring['shape']): Ring => ({
    c: [0, 0, z],
    u: [1, 0, 0],
    v: [0, 1, 0],
    color: 0xffffff,
    ...(shape ? { shape } : {}),
  });

  it('places each vertex at u * sx + v * sy of the shape instead of an ellipse', () => {
    // A square outline: the circle's cos and sin pushed out to the box.
    const square = (a: number): readonly [number, number] => {
      const c = Math.cos(a);
      const s = Math.sin(a);
      const k = 1 / Math.max(Math.abs(c), Math.abs(s));
      return [c * k, s * k];
    };
    const geometry = new Lump().loft([ring(0, square), ring(1, square)], 8).build();
    const pos = geometry.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      expect(Math.max(Math.abs(pos.getX(i)), Math.abs(pos.getY(i)))).toBeCloseTo(1, 5);
    }
  });

  it('stays an ellipse without a shape', () => {
    const geometry = new Lump().loft([ring(0), ring(1)], 8).build();
    const pos = geometry.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      expect(Math.hypot(pos.getX(i), pos.getY(i))).toBeCloseTo(1, 5);
    }
  });
});
