import { afterAll, expect, it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { Mesh, Ray, Triangle, Vector3 } from 'three';
import { createRider } from './actors';
import { BIKE } from './riderRound';
import { measureModel } from './modelSheetModels';

const measurements: Record<string, number> = {};
afterAll(() => {
  if (process.env.MODEL_MEASURE_OUT)
    writeFileSync(
      `${process.env.MODEL_MEASURE_OUT}.drivetrain.json`,
      JSON.stringify(measurements, null, 2),
    );
});

const actor = createRider(0, false, 'round', 0.5);
const mesh = (name: string) => actor.root.getObjectByName(name) as Mesh;
const positions = (name: string) => {
  const p = mesh(name).geometry.getAttribute('position');
  return Array.from({ length: p.count }, (_, i) => new Vector3().fromBufferAttribute(p, i));
};
const distance = (a: readonly number[], b: readonly number[]) =>
  Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!);

it('sizes the largest production cassette cog to 120–140 mm at figure scale, with five shrinking steps', () => {
  const p = positions('cassette');
  const stations = [...new Set(p.map((v) => v.x))].sort((a, b) => a - b);
  const radii = stations.map((x) =>
    Math.max(...p.filter((v) => v.x === x).map((v) => Math.hypot(v.y, v.z))),
  );
  expect(Math.max(...radii) * 2 * actor.rig!.bike).toBeGreaterThanOrEqual(0.12);
  expect(Math.max(...radii) * 2 * actor.rig!.bike).toBeLessThanOrEqual(0.14 + 1e-8);
  expect(stations).toHaveLength(10);
  for (let i = 2; i < radii.length; i += 2) expect(radii[i]).toBeLessThan(radii[i - 2]!);
});

it('hangs both pulleys below and behind the axle, clear even of the largest cog', () => {
  const d = BIKE.drivetrain;
  for (const p of [d.upperPulley, d.lowerPulley]) {
    expect(p[1] - BIKE.rearAxle[1]).toBeGreaterThanOrEqual(0.015);
    expect(BIKE.rearAxle[0] - p[0]).toBeGreaterThanOrEqual(0.08);
    expect(distance(p, BIKE.rearAxle) - BIKE.cassette.radii[0] - d.pulleyRadius).toBeGreaterThan(
      0.003,
    );
  }
  expect(d.lowerPulley[1]).toBeGreaterThan(d.upperPulley[1] + 0.015);
  expect(distance(d.upperPulley, d.lowerPulley)).toBeGreaterThan(0.055);
});

it('keeps every derailleur triangle outside the solid stepped cassette envelope', () => {
  const cassette = positions('cassette');
  const stations = [...new Set(cassette.map((v) => v.x))].sort((a, b) => a - b);
  const g = mesh('derailleur').geometry;
  const p = positions('derailleur');
  let clearance = Infinity;
  for (let i = 0; i < g.index!.count; i += 3) {
    const [a, b, c] = [0, 1, 2].map((j) => p[g.index!.getX(i + j)]!);
    const steps = Math.ceil(
      Math.max(a!.distanceTo(b!), a!.distanceTo(c!), b!.distanceTo(c!)) / 0.0005,
    );
    for (let u = 0; u <= steps; u++)
      for (let v = 0; v <= steps - u; v++) {
        const q = a!
          .clone()
          .multiplyScalar(1 - (u + v) / steps)
          .addScaledVector(b!, u / steps)
          .addScaledVector(c!, v / steps);
        for (let s = 0; s < stations.length; s += 2) {
          const x0 = stations[s]!,
            x1 = stations[s + 1]!;
          const r = Math.max(
            ...cassette.filter((v) => v.x === x0).map((v) => Math.hypot(v.y, v.z)),
          );
          const lateral = Math.max(x0 - q.x, q.x - x1);
          const radial = Math.hypot(q.y - BIKE.rearAxle[0], q.z - BIKE.rearAxle[1]) - r;
          clearance = Math.min(
            clearance,
            Math.hypot(Math.max(0, lateral), Math.max(0, radial)) +
              Math.min(0, Math.max(lateral, radial)),
          );
        }
      }
  }
  // Distance to a solid is 1-Lipschitz: subtract the maximum sample spacing for a lower bound.
  measurements.derailleurCassetteClearanceLowerBound = clearance - 0.0005;
  expect(clearance - 0.0005).toBeGreaterThan(0.001);
});

it('closes the chain at the chainring and draws one connected watertight loop', () => {
  const path = BIKE.drivetrain.path;
  expect(new Vector3(...path[0]!).distanceTo(new Vector3(...path.at(-1)!))).toBeLessThan(1e-9);
  const g = mesh('chain').geometry,
    p = positions('chain');
  const key = (i: number) =>
    p[i]!.toArray()
      .map((n) => n.toFixed(7))
      .join(',');
  const edges = new Map<string, number>();
  const neighbors = new Map<string, Set<string>>();
  for (let i = 0; i < g.index!.count; i += 3)
    for (const [a, b] of [
      [0, 1],
      [1, 2],
      [2, 0],
    ]) {
      const ends = [key(g.index!.getX(i + a!)), key(g.index!.getX(i + b!))];
      for (const [from, to] of [ends, [...ends].reverse()]) {
        if (!neighbors.has(from!)) neighbors.set(from!, new Set());
        neighbors.get(from!)!.add(to!);
      }
      const k = ends.sort().join('|');
      edges.set(k, (edges.get(k) ?? 0) + 1);
    }
  expect([...edges.values()].every((n) => n === 2)).toBe(true);
  const visited = new Set<string>();
  const pending = [key(0)];
  while (pending.length) {
    const node = pending.pop()!;
    if (visited.has(node)) continue;
    visited.add(node);
    pending.push(...neighbors.get(node)!);
  }
  expect(visited.size).toBe(neighbors.size);
  measurements.chainEndpointGap = new Vector3(...path[0]!).distanceTo(new Vector3(...path.at(-1)!));
  const [y, z] = BIKE.bottomBracket;
  expect(Math.min(...p.map((v) => v.z))).toBeLessThan(z - 0.095);
  expect(Math.max(...p.filter((v) => v.z < z).map((v) => v.y))).toBeGreaterThan(y + 0.09);
});

it('rounds the crown shoulder down into the blades while meeting the head tube and clearing the tire', () => {
  const g = mesh('fork crown').geometry,
    p = positions('fork crown');
  const top = (x: number) => {
    const ray = new Ray(new Vector3(x, 1, BIKE.forkCrown[1]), new Vector3(0, -1, 0));
    const ys: number[] = [];
    for (let i = 0; i < g.index!.count; i += 3) {
      const hit = ray.intersectTriangle(
        p[g.index!.getX(i)]!,
        p[g.index!.getX(i + 1)]!,
        p[g.index!.getX(i + 2)]!,
        false,
        new Vector3(),
      );
      if (hit) ys.push(hit.y);
    }
    return Math.max(...ys);
  };
  measurements.crownCenterToShoulderDrop = top(0) - top(0.035);
  measurements.crownShoulderToBladeDrop = top(0.035) - top(0.05);
  measurements.crownTireClearance = Math.min(...p.map((v) => v.y)) - (BIKE.frontAxle[0] + 0.336);
  expect(top(0) - top(0.035)).toBeGreaterThan(0.004);
  expect(top(0.035) - top(0.05)).toBeGreaterThan(0.005);
  expect(top(0)).toBeGreaterThan(BIKE.headTubeBottom[0]);
  expect(Math.min(...p.map((v) => v.y)) - (BIKE.frontAxle[0] + 0.336)).toBeGreaterThan(0.007);
});

it('keeps each changed part within ten percent of its original triangle budget', () => {
  for (const [name, before] of [
    ['cassette', 200],
    ['derailleur', 96],
    ['chain', 88],
    ['fork crown', 80],
  ] as const) {
    const n = measureModel(mesh(name)).triangles;
    expect(n, name).toBeGreaterThanOrEqual(before * 0.9);
    expect(n, name).toBeLessThanOrEqual(before * 1.1);
  }
});

it('wraps the chainring and selected cog, reverses around the upper pulley, and clears the chainstay', () => {
  const d = BIKE.drivetrain,
    path = d.path;
  for (const [center, radius, sign] of [
    [BIKE.bottomBracket, 0.1, 1],
    [BIKE.rearAxle, d.cogRadius, 1],
    [d.upperPulley, d.pulleyRadius, -1],
    [d.lowerPulley, d.pulleyRadius, 1],
  ] as const) {
    let sweep = 0;
    for (let i = 0; i + 1 < path.length; i++) {
      const a = path[i]!,
        b = path[i + 1]!;
      if (distance(a, center) > radius * 1.5 || distance(b, center) > radius * 1.5) continue;
      const cross =
        (a[0] - center[0]) * (b[1] - center[1]) - (a[1] - center[1]) * (b[0] - center[0]);
      const dot = (a[0] - center[0]) * (b[0] - center[0]) + (a[1] - center[1]) * (b[1] - center[1]);
      sweep += Math.atan2(cross, dot);
      // No chord cuts through a cog or pulley, except the intended chain thickness engagement.
      const dy = b[0] - a[0],
        dz = b[1] - a[1];
      const t = Math.max(
        0,
        Math.min(1, ((center[0] - a[0]) * dy + (center[1] - a[1]) * dz) / (dy * dy + dz * dz)),
      );
      expect(distance([a[0] + t * dy, a[1] + t * dz], center)).toBeGreaterThanOrEqual(
        radius - 0.001,
      );
    }
    expect(sweep * sign).toBeGreaterThan(0.6);
  }
  const start = new Vector3(0.015, ...BIKE.bottomBracket),
    end = new Vector3(0.06, ...BIKE.rearAxle);
  const axis = end.clone().sub(start);
  let gap = Infinity;
  for (let i = 0; i + 1 < path.length; i++) {
    const a = new Vector3(path[i]![2], path[i]![0], path[i]![1]);
    const b = new Vector3(path[i + 1]![2], path[i + 1]![0], path[i + 1]![1]);
    const steps = Math.ceil(a.distanceTo(b) / 0.001);
    for (let j = 0; j <= steps; j++) {
      const q = a.clone().lerp(b, j / steps);
      const t = Math.max(0, Math.min(1, q.clone().sub(start).dot(axis) / axis.lengthSq()));
      gap = Math.min(
        gap,
        q.distanceTo(start.clone().addScaledVector(axis, t)) - 0.0105 * actor.rig!.tube - 0.0035,
      );
    }
  }
  measurements.chainstayClearanceLowerBound = gap - 0.0005;
  expect(gap - 0.0005).toBeGreaterThan(0.002);
});

it('joins the hanger to the rear dropout rather than floating outboard of it', () => {
  const frame = mesh('frame').geometry,
    p = positions('frame');
  const triangle = new Triangle(),
    target = new Vector3();
  let gap = Infinity;
  let intersections = 0;
  const hanger = mesh('derailleur').geometry,
    vertices = positions('derailleur');
  for (let j = 0; j < hanger.index!.count; j += 3) {
    for (const [a, b] of [
      [0, 1],
      [1, 2],
      [2, 0],
    ]) {
      const start = vertices[hanger.index!.getX(j + a!)]!,
        end = vertices[hanger.index!.getX(j + b!)]!;
      const ray = new Ray(start, end.clone().sub(start).normalize());
      for (let i = 0; i < frame.index!.count; i += 3) {
        const hit = ray.intersectTriangle(
          p[frame.index!.getX(i)]!,
          p[frame.index!.getX(i + 1)]!,
          p[frame.index!.getX(i + 2)]!,
          false,
          target,
        );
        if (hit && start.distanceTo(hit) <= start.distanceTo(end)) intersections++;
      }
    }
  }
  expect(intersections).toBeGreaterThan(0);
  for (const v of positions('derailleur')) {
    for (let i = 0; i < frame.index!.count; i += 3) {
      triangle.set(
        p[frame.index!.getX(i)]!,
        p[frame.index!.getX(i + 1)]!,
        p[frame.index!.getX(i + 2)]!,
      );
      gap = Math.min(gap, v.distanceTo(triangle.closestPointToPoint(v, target)));
    }
  }
  measurements.hangerDropoutSurfaceGap = gap;
  expect(gap).toBeLessThan(0.001);
});
