import { Box3, type BufferGeometry, Color } from 'three';
import { describe, expect, it } from 'vitest';
import { PropBuilder } from './propKit';
import type { Vec3 } from '../meshBuilder';

/** One prop in the library: what it is, how big it really is, and how many triangles it may cost. */
export interface PropSpec {
  id: string;
  family: string;
  /** Most triangles it may use. */
  budget: number;
  /** Real-world extents in meters: x across, y up, z along the facing. */
  size: Vec3;
  build: (b: PropBuilder, variant?: number) => void;
}

export function buildProp(spec: PropSpec): { geometry: BufferGeometry; triangles: number } {
  const b = new PropBuilder();
  spec.build(b);
  return { geometry: b.build(), triangles: b.triangleCount };
}

/** The checks every prop must pass, registered as vitest cases. */
export function describeProps(family: string, specs: readonly PropSpec[]): void {
  describe(`${family} props`, () => {
    for (const spec of specs) {
      describe(spec.id, () => {
        const { geometry, triangles } = buildProp(spec);
        const box = new Box3().setFromBufferAttribute(geometry.getAttribute('position') as never);
        const extent = [box.max.x - box.min.x, box.max.y - box.min.y, box.max.z - box.min.z];

        it(`uses at most ${spec.budget} triangles`, () => {
          expect(triangles).toBeGreaterThan(0);
          expect(triangles).toBeLessThanOrEqual(spec.budget);
        });

        it('matches its stated real size within 5%', () => {
          spec.size.forEach((want, axis) => {
            expect(Math.abs((extent[axis] ?? Infinity) - want)).toBeLessThanOrEqual(
              want * 0.05 + 0.01,
            );
          });
        });

        it('sits on the ground', () => {
          expect(Math.abs(box.min.y)).toBeLessThanOrEqual(0.01);
        });

        it('is the same every time', () => {
          const again = buildProp(spec).geometry;
          expect(Array.from(again.getAttribute('position').array)).toEqual(
            Array.from(geometry.getAttribute('position').array),
          );
          expect(Array.from(again.getAttribute('color').array)).toEqual(
            Array.from(geometry.getAttribute('color').array),
          );
        });

        it('carries vertex colors and no texture coordinates (so no lettering)', () => {
          const color = geometry.getAttribute('color');
          expect(color.count).toBe(geometry.getAttribute('position').count);
          expect(geometry.getAttribute('uv')).toBeUndefined();
          expect(Array.from(color.array).every(Number.isFinite)).toBe(true);
          expect(Array.from(geometry.getAttribute('position').array).every(Number.isFinite)).toBe(
            true,
          );
        });

        it('has no zero-area triangles', () => {
          const n = geometry.getAttribute('normal');
          for (let i = 0; i < n.count; i++) {
            expect(Math.hypot(n.getX(i), n.getY(i), n.getZ(i))).toBeGreaterThan(0.99);
          }
        });
      });
    }
  });
}

/** The bounding box of what a builder has drawn so far. */
export function boundsOf(b: PropBuilder): Box3 {
  return new Box3().setFromBufferAttribute(b.build().getAttribute('position') as never);
}

/** Indices of the vertices whose color is `hex`, allowing for the face shading the builder applies. */
export function verticesOfColor(b: PropBuilder, hex: number): number[] {
  const c = b.build().getAttribute('color');
  const want = new Color().setHex(hex);
  const peak = Math.max(want.r, want.g, want.b, 1e-6);
  const out: number[] = [];
  for (let i = 0; i < c.count; i++) {
    const k = Math.max(c.getX(i), c.getY(i), c.getZ(i)) / peak;
    const near = (got: number, target: number): boolean =>
      Math.abs(got - target * k) <= 0.01 + 0.08 * target * k;
    if (
      k > 0.5 &&
      k < 1.05 &&
      near(c.getX(i), want.r) &&
      near(c.getY(i), want.g) &&
      near(c.getZ(i), want.b)
    )
      out.push(i);
  }
  return out;
}

/** How many vertices of a builder's mesh are (nearly) the given hex color. */
export function countColor(b: PropBuilder, hex: number): number {
  return verticesOfColor(b, hex).length;
}

/** The mean position of the vertices of one color (NaN components when there are none). */
export function centroidOfColor(b: PropBuilder, hex: number): [number, number, number] {
  const p = b.build().getAttribute('position');
  const ids = verticesOfColor(b, hex);
  const mean = (get: (i: number) => number): number =>
    ids.reduce((s, i) => s + get(i), 0) / ids.length;
  return [mean((i) => p.getX(i)), mean((i) => p.getY(i)), mean((i) => p.getZ(i))];
}
