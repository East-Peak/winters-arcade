import { Box3, type BufferGeometry } from 'three';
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
  build: (b: PropBuilder) => void;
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
