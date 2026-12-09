import { rigFor } from './riderRound';
import { writeFileSync } from 'node:fs';
import { Box3, Color, FrontSide, Mesh, MeshLambertMaterial, Ray, Triangle, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { motoHelmet } from './motoHelmet';
import { createRoundMoto } from './motoRound';

const smoked = new Color(0x0a101b);
const ventColor = new Color(0x151820);
const trimColor = new Color(0x1c1d22);
function faces(style: number, far: boolean) {
  const g = motoHelmet(style, far).build();
  const p = g.getAttribute('position');
  const c = g.getAttribute('color');
  return Array.from({ length: g.index!.count / 3 }, (_, f) => {
    const ids = [0, 1, 2].map((k) => g.index!.getX(f * 3 + k));
    const vertices = ids.map((i) => new Vector3().fromBufferAttribute(p, i));
    return {
      triangle: new Triangle(vertices[0]!, vertices[1]!, vertices[2]!),
      colors: ids.map((i) => new Color().setRGB(c.getX(i), c.getY(i), c.getZ(i))),
      visor:
        vertices.every((v) => v.y > 0.12 * rigFor(style).head) &&
        ids.every((i) => c.getX(i) < 0.01 && c.getY(i) < 0.01),
      vent: ids.every((i) => Math.abs(c.getX(i) - ventColor.r) < 1e-7),
      trim: ids.every((i) => Math.abs(c.getX(i) - trimColor.r) < 1e-7),
      shell: ids.every((i) => c.getX(i) > 0.5),
    };
  });
}

// Exact triangle separation: vertex/face, interior edge/edge, and edge/face
// crossings. Checking vertices alone misses a collision in the middle of a face.
function triangleDistance(a: Triangle, b: Triangle): number {
  let distance = Infinity;
  const av = [a.a, a.b, a.c],
    bv = [b.a, b.b, b.c];
  for (const [vertices, other] of [
    [av, b],
    [bv, a],
  ] as const) {
    for (let i = 0; i < 3; i++) {
      const p = vertices[i]!,
        q = vertices[(i + 1) % 3]!;
      distance = Math.min(distance, other.closestPointToPoint(p, new Vector3()).distanceTo(p));
      const ray = new Ray(p, q.clone().sub(p).normalize());
      const hit = ray.intersectTriangle(other.a, other.b, other.c, false, new Vector3());
      if (hit && hit.distanceTo(p) <= q.distanceTo(p) + 1e-10) return 0;
    }
  }
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 3; j++) {
      const p = av[i]!,
        q = bv[j]!;
      const u = av[(i + 1) % 3]!.clone().sub(p),
        v = bv[(j + 1) % 3]!.clone().sub(q);
      const w = p.clone().sub(q);
      const aa = u.dot(u),
        bb = u.dot(v),
        cc = v.dot(v),
        dd = u.dot(w),
        ee = v.dot(w);
      const denominator = aa * cc - bb * bb;
      if (denominator <= 1e-20) continue; // Parallel edges are covered by vertex/face distances.
      const s = (bb * ee - cc * dd) / denominator,
        t = (aa * ee - bb * dd) / denominator;
      if (s >= 0 && s <= 1 && t >= 0 && t <= 1)
        distance = Math.min(
          distance,
          p.clone().addScaledVector(u, s).distanceTo(q.clone().addScaledVector(v, t)),
        );
    }
  return distance;
}

// Orthographic projection of front-facing triangles, with a depth buffer: count
// the union, never the hidden white faces underneath the visor or back faces.
function projection(fs: ReturnType<typeof faces>, side: boolean, sign = 1) {
  const n = 160;
  const points = fs.flatMap((f) => [f.triangle.a, f.triangle.b, f.triangle.c]);
  const horizontal = (p: Vector3) => (side ? p.z : p.x);
  const depth = (p: Vector3) => (side ? -sign * p.x : p.z);
  const lo = Math.min(...points.map(horizontal));
  const hi = Math.max(...points.map(horizontal));
  const top = Math.max(...points.map((p) => p.y));
  const depths = new Float64Array(n * n).fill(Infinity);
  const mask = new Uint8Array(n * n);
  for (const f of fs) {
    const normal = f.triangle.getNormal(new Vector3());
    if ((side ? sign * normal.x : -normal.z) <= 0) continue;
    const projected = [f.triangle.a, f.triangle.b, f.triangle.c].map(
      (p) => new Vector3(horizontal(p), p.y, 0),
    );
    const t = new Triangle(projected[0]!, projected[1]!, projected[2]!);
    const bary = new Vector3();
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const q = new Vector3(lo + ((x + 0.5) / n) * (hi - lo), ((y + 0.5) / n) * top, 0);
        if (!t.containsPoint(q)) continue;
        t.getBarycoord(q, bary);
        const d =
          bary.x * depth(f.triangle.a) +
          bary.y * depth(f.triangle.b) +
          bary.z * depth(f.triangle.c);
        const k = y * n + x;
        if (d < depths[k]!) {
          depths[k] = d;
          mask[k] = f.visor ? 2 : f.vent ? 3 : f.trim ? 4 : 1;
        }
      }
  }
  const visible = Array.from(mask.entries()).filter(([, v]) => v === 2);
  const columns = new Set(visible.map(([i]) => i % n));
  let run = 0,
    longest = 0;
  for (let x = 0; x < n; x++) {
    run = columns.has(x) ? run + 1 : 0;
    longest = Math.max(longest, run);
  }
  return {
    areas: [2, 3, 4].map(
      (id) => (mask.filter((v) => v === id).length * ((hi - lo) * top)) / (n * n),
    ),
    fraction: visible.length / mask.filter((v) => v > 0).length,
    length: longest / n,
  };
}

for (const style of [0, 0.5, 1])
  for (const far of [false, true]) {
    describe(`visor style=${style} far=${far}`, () => {
      it('has outward-wound trim and symmetric visible visor, vent and trim on both sides', () => {
        const fs = faces(style, far);
        const left = projection(fs, true, -1);
        const right = projection(fs, true, 1);
        for (let i = 0; i < 3; i++) {
          expect(left.areas[i]).toBeGreaterThan(0);
          expect(
            Math.abs(left.areas[i]! - right.areas[i]!) / Math.max(left.areas[i]!, right.areas[i]!),
          ).toBeLessThanOrEqual(0.02);
        }
        expect(left.length).toBeGreaterThanOrEqual(0.3);
        expect(right.length).toBeGreaterThanOrEqual(0.3);
        for (const { triangle: t } of fs.filter((f) => f.trim)) {
          const center = t.getMidpoint(new Vector3());
          const outward = new Vector3(center.x, 0, center.z);
          const normal = t.getNormal(new Vector3());
          if (Math.abs(normal.y) < 0.99) expect(normal.dot(outward)).toBeGreaterThan(0);
          else expect(normal.y).toBeLessThan(0); // The collar cap faces down.
        }
      });
      it('uses blue-black on every visor face vertex', () => {
        const visor = faces(style, far).filter((f) => f.visor);
        expect(visor.length).toBeGreaterThan(0);
        for (const f of visor)
          for (const c of f.colors) {
            expect(c.r).toBeCloseTo(smoked.r, 6);
            expect(c.g).toBeCloseTo(smoked.g, 6);
            expect(c.b).toBeCloseTo(smoked.b, 6);
          }
      });
      it('visibly covers 25% of the front silhouette and 30% of side length', () => {
        const fs = faces(style, far);
        if (process.env.MODEL_MEASURE_OUT)
          writeFileSync(
            `${process.env.MODEL_MEASURE_OUT}-${style}-${far}.json`,
            JSON.stringify({
              front: projection(fs, false),
              side: projection(fs, true),
              left: projection(fs, true, -1),
              triangles: fs.length,
            }),
          );
        const size = new Box3()
          .setFromPoints(fs.flatMap((f) => [f.triangle.a, f.triangle.b, f.triangle.c]))
          .getSize(new Vector3())
          .divideScalar(rigFor(style).head);
        expect(size.x).toBeCloseTo(0.237, 6);
        expect(size.y).toBeCloseTo(0.27, 6);
        expect(size.z).toBeCloseTo(0.305, 6);
        expect(projection(fs, false).fraction).toBeGreaterThanOrEqual(0.25);
        expect(projection(fs, true).length).toBeGreaterThanOrEqual(0.3);
      });
      it('clears the white shell by at least 4 mm across each visor face', () => {
        const fs = faces(style, far);
        const shell = fs.filter((f) => f.shell);
        let clearance = Infinity;
        for (const v of fs.filter((f) => f.visor))
          for (const s of shell)
            clearance = Math.min(clearance, triangleDistance(v.triangle, s.triangle));
        if (process.env.MODEL_MEASURE_OUT)
          writeFileSync(
            `${process.env.MODEL_MEASURE_OUT}-${style}-${far}-clearance.json`,
            JSON.stringify({ clearance }),
          );
        expect(clearance).toBeGreaterThanOrEqual(0.004);
      });
    });
  }

it('renders the vertex colors on the actual motorcycle helmet', () => {
  const helmet = createRoundMoto(0.5).ref.getObjectByName('ref') as Mesh;
  expect((helmet.material as MeshLambertMaterial).side).toBe(FrontSide);
  expect((helmet.material as MeshLambertMaterial).vertexColors).toBe(true);
});

it('has a dark chin vent below the visor and a continuous dark neck roll', () => {
  const fs = faces(0, false);
  const dark = fs.filter((f) => f.colors.every((c) => Math.max(c.r, c.g, c.b) < 0.025));
  expect(
    dark.some(({ triangle: t }) =>
      [t.a, t.b, t.c].every((p) => p.y > 0.07 && p.y < 0.12 && p.z < -0.15),
    ),
  ).toBe(true);
  const roll = dark.filter(({ triangle: t }) => [t.a, t.b, t.c].every((p) => p.y <= 0.028));
  expect(roll.length).toBeGreaterThanOrEqual(24);
});
