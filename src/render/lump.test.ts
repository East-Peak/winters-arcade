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

describe('Lump.surface', () => {
  const grid = (): [number, number, number][][] =>
    [0, 1, 2].map((r) => [0, 1, 2, 3].map((c) => [c, r, 0] as [number, number, number]));

  it('skins a grid with shared vertices, one color per vertex and smooth normals', () => {
    const geometry = new Lump()
      .surface(grid(), (r) => (r === 0 ? 0xff0000 : r === 1 ? 0x00ff00 : 0x0000ff), [0, 0, 1])
      .build();
    const pos = geometry.getAttribute('position');
    const color = geometry.getAttribute('color');
    expect(pos.count).toBe(12); // shared, not four per cell
    expect(geometry.index!.count / 3).toBe(12); // 2 x 3 cells x 2 triangles
    // Colors are per vertex: the three rows differ.
    const rows = new Set<number>();
    for (let i = 0; i < pos.count; i++)
      rows.add(Math.round(color.getX(i) * 1000) + 7 * Math.round(color.getY(i) * 1000));
    expect(rows.size).toBe(3);
    const normal = geometry.getAttribute('normal');
    for (let i = 0; i < pos.count; i++) expect(normal.getZ(i)).toBeCloseTo(1, 5);
  });

  it('winds the faces toward the outward direction', () => {
    const geometry = new Lump().surface(grid(), () => 0xffffff, [0, 0, -1]).build();
    const normal = geometry.getAttribute('normal');
    expect(normal.getZ(0)).toBeCloseTo(-1, 5);
    // And the triangles face that way too: the first triangle's winding normal points -z.
    const pos = geometry.getAttribute('position');
    const index = geometry.index!;
    const a = [pos.getX(index.getX(0)), pos.getY(index.getX(0)), pos.getZ(index.getX(0))];
    const b = [pos.getX(index.getX(1)), pos.getY(index.getX(1)), pos.getZ(index.getX(1))];
    const c = [pos.getX(index.getX(2)), pos.getY(index.getX(2)), pos.getZ(index.getX(2))];
    const cross = (b[0]! - a[0]!) * (c[1]! - a[1]!) - (b[1]! - a[1]!) * (c[0]! - a[0]!);
    expect(cross).toBeLessThan(0);
  });
});
