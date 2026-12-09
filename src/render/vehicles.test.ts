import { Box3, BufferGeometry, Color, Ray, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { shade } from './riderRound';
import { KINDS, SIZES, vehicleGeometry, vehicleShape, type VehicleKind } from './vehicles';

const RANGE: Record<VehicleKind, [number, number]> = {
  sedan: [1200, 2600],
  pickup: [1200, 2600],
  van: [1200, 2600],
  truck: [1200, 3000],
};

const boxOf = (g: BufferGeometry): Box3 =>
  new Box3().setFromBufferAttribute(g.getAttribute('position') as never);
const colors = (g: BufferGeometry): number[][] => {
  const c = g.getAttribute('color');
  return Array.from({ length: c.count }, (_, i) => [c.getX(i), c.getY(i), c.getZ(i)]);
};
const near = (c: number[], hex: number, tol = 0.12): boolean => {
  const t = new Color(hex);
  return Math.abs(c[0]! - t.r) < tol && Math.abs(c[1]! - t.g) < tol && Math.abs(c[2]! - t.b) < tol;
};

describe('the freeway vehicles', () => {
  for (const kind of KINDS) {
    describe(kind, () => {
      const shape = vehicleShape(kind);
      const all = vehicleGeometry(kind);

      it('is built from as many triangles as a hero model, not a few boxes', () => {
        const n = shape.body.triangleCount + shape.detail.triangleCount;
        expect(n).toBeGreaterThanOrEqual(RANGE[kind][0]);
        expect(n).toBeLessThanOrEqual(RANGE[kind][1]);
        expect(all.index!.count / 3).toBe(n);
      });

      it('stands on its wheels: the lowest point is the ground', () => {
        expect(Math.abs(boxOf(all).min.y)).toBeLessThan(0.01);
      });

      it('has every wheel center inside its arch, and each wheel sits on the ground', () => {
        expect(shape.wheels.length).toBe(kind === 'truck' ? 6 : 4);
        for (const w of shape.wheels) {
          expect(w.y - w.r).toBeCloseTo(0, 5);
          const arch = shape.arches.find((a) => a.x === w.x && Math.sign(a.z) === Math.sign(w.z))!;
          expect(arch.r).toBeGreaterThan(w.r);
          expect(Math.hypot(w.x - arch.x, w.y - arch.y)).toBeLessThan(arch.r - w.r);
        }
      });

      it('is its real size, to within 5%', () => {
        const size = boxOf(all).getSize(new Vector3());
        const real = SIZES[kind];
        expect(Math.abs(size.x - real.length) / real.length).toBeLessThan(0.05);
        expect(Math.abs(size.z - real.width) / real.width).toBeLessThan(0.05);
        expect(Math.abs(size.y - real.height) / real.height).toBeLessThan(0.05);
        // And its stated length is the traffic plan's spacing length.
        expect(shape.length).toBe(real.length);
      });

      it('lets the instance color paint the body and nothing else', () => {
        const tint = all.getAttribute('tint');
        const rgb = colors(all);
        let bodies = 0;
        for (let i = 0; i < tint.count; i++) {
          if (tint.getX(i) > 0) {
            bodies++;
            const [r, g, b] = rgb[i]!;
            expect(Math.abs(r! - g!)).toBeLessThan(0.005);
            expect(Math.abs(g! - b!)).toBeLessThan(0.005);
          }
        }
        expect(bodies).toBe(shape.body.build().getAttribute('position').count);
        const fixed = rgb.filter((_, i) => tint.getX(i) === 0);
        expect(
          fixed.some((c) => near(c, 0x2a323b)),
          'glass',
        ).toBe(true);
        expect(
          fixed.some((c) => near(c, 0x1b1b1f)),
          'tires',
        ).toBe(true);
        expect(
          fixed.some((c) => near(c, 0xf6efc8)),
          'headlights',
        ).toBe(true);
        expect(
          fixed.some((c) => near(c, 0xd2352b)),
          'tail lights',
        ).toBe(true);
      });

      it('is smooth: indexed, with a unit normal on every vertex', () => {
        expect(all.index).not.toBeNull();
        const n = all.getAttribute('normal');
        for (let i = 0; i < n.count; i += 7) {
          expect(Math.hypot(n.getX(i), n.getY(i), n.getZ(i))).toBeCloseTo(1, 3);
        }
      });
    });
  }

  it('builds each prototype once and hands every car the same geometry', () => {
    for (const kind of KINDS) expect(vehicleGeometry(kind)).toBe(vehicleGeometry(kind));
    expect(vehicleGeometry('pickup', true)).toBe(vehicleGeometry('pickup', true));
    expect(vehicleGeometry('pickup', true)).not.toBe(vehicleGeometry('pickup'));
  });

  it('keeps the loaded pickup (hay and a dog) to 2,600 triangles', () => {
    const g = vehicleGeometry('pickup', true);
    expect(g.index!.count / 3).toBeLessThanOrEqual(2600);
  });

  it('has a pickup with hay in its bed that is bigger than the empty one, and a little taller', () => {
    const [a, b] = [vehicleGeometry('pickup'), vehicleGeometry('pickup', true)];
    expect(b.index!.count).toBeGreaterThan(a.index!.count);
    // The dog's ears and the stacked bale stand a little over the cab.
    expect(boxOf(b).max.y).toBeLessThan(SIZES.pickup.height + 0.35);
  });
});

// Vertical cross-sections catch glass cutting back through a station break and closed bed lids.
function topSurface(g: BufferGeometry, x: number, z: number): number {
  const p = g.getAttribute('position'),
    idx = g.index!;
  const ray = new Ray(new Vector3(x, 10, z), new Vector3(0, -1, 0));
  let top = -Infinity;
  for (let k = 0; k < idx.count; k += 3) {
    const hit = ray.intersectTriangle(
      ...([0, 1, 2].map((j) => new Vector3().fromBufferAttribute(p, idx.getX(k + j))) as [
        Vector3,
        Vector3,
        Vector3,
      ]),
      false,
      new Vector3(),
    );
    if (hit) top = Math.max(top, hit.y);
  }
  return top;
}

describe('continuous glazing and an open cargo tub', () => {
  for (const kind of KINDS) {
    it(`${kind}: contains every driver vertex below the cab skin`, () => {
      const shape = vehicleShape(kind),
        body = shape.body.build(),
        detail = shape.detail.build();
      const p = detail.getAttribute('position'),
        c = detail.getAttribute('color');
      const brown = new Color(0x4d3b30);
      let count = 0;
      for (let i = 0; i < p.count; i++)
        if (
          new Color().fromBufferAttribute(c, i).equals(brown) ||
          (Math.abs(c.getX(i) - brown.r) < 1e-7 &&
            Math.abs(c.getY(i) - brown.g) < 1e-7 &&
            Math.abs(c.getZ(i) - brown.b) < 1e-7)
        ) {
          count++;
          expect(p.getY(i)).toBeLessThan(topSurface(body, p.getX(i), p.getZ(i)) - 0.015);
        }
      expect(count).toBeGreaterThan(0);
    });
    it(`${kind}: windshield triangle centers stay outside the body`, () => {
      const shape = vehicleShape(kind),
        body = shape.body.build(),
        detail = shape.detail.build();
      const p = detail.getAttribute('position'),
        c = detail.getAttribute('color'),
        idx = detail.index!;
      const glass = [2, 3, 4].flatMap((n) =>
        Array.from({ length: n + 1 }, (_, i) => new Color(shade(0x2a323b, 0.85 + (0.3 * i) / n))),
      );
      const from = { sedan: 0.66, pickup: 0.58, van: 1.4, truck: 3.7 }[kind];
      let count = 0;
      for (let k = 0; k < idx.count; k += 3) {
        const ids = [0, 1, 2].map((j) => idx.getX(k + j));
        if (
          !ids.every((i) =>
            glass.some(
              (g) =>
                Math.abs(c.getX(i) - g.r) < 1e-7 &&
                Math.abs(c.getY(i) - g.g) < 1e-7 &&
                Math.abs(c.getZ(i) - g.b) < 1e-7,
            ),
          )
        )
          continue;
        const center = ids
          .reduce((v, i) => v.add(new Vector3().fromBufferAttribute(p, i)), new Vector3())
          .divideScalar(3);
        if (center.x < from || Math.abs(center.z) > 0.5) continue;
        count++;
        expect(center.y).toBeGreaterThan(topSurface(body, center.x, center.z) + 0.001);
      }
      expect(count).toBeGreaterThan(3);
    });
  }
  it('pickup: keeps a recessed floor below low bed walls, with no body lid', () => {
    const shape = vehicleShape('pickup');
    for (const x of [-2, -1.5, -1]) {
      expect(topSurface(shape.body.build(), x, 0)).toBeLessThan(0.9);
      expect(topSurface(shape.detail.build(), x, 0)).toBeLessThan(0.9);
    }
  });
});
