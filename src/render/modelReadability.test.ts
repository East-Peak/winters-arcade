import { expect, it } from 'vitest';
import { Box3, Mesh, Vector3, Ray } from 'three';
import { PropBuilder } from './props/propKit';
import { BIKE, forearmLump, rigFor, seat } from './riderRound';
import { bottleLump } from './props/feedKit';
import { createRoundMoto } from './motoRound';
import { buildSheetModel } from './modelSheetModels';
import { personFigure, PERSON_SCALE } from './personBody';
import { CROWD_BARRIER_TOP } from './props/person';

it('both parked wheels have at least 14 sides, measured from tire edges only', async () => {
  const { parkedBike } = await import('./props/parkedBike');
  const { PALETTE } = await import('./palette');
  const directions = [new Set<number>(), new Set<number>()];
  class Tires extends PropBuilder {
    override tri(
      a: [number, number, number],
      b: [number, number, number],
      c: [number, number, number],
      color: number,
      shade = 1,
    ): this {
      if (color === PALETTE.tire)
        for (const [p, q] of [
          [a, b],
          [b, c],
          [c, a],
        ] as const) {
          const dx = q[0] - p[0],
            dy = q[1] - p[1];
          if (Math.hypot(dx, dy) > 0.06 && Math.abs(q[2] - p[2]) < 1e-8) {
            const side =
              (a[0] + b[0] + c[0]) / 3 < -(BIKE.rearAxle[1] + BIKE.frontAxle[1]) / 2 ? 0 : 1;
            const angle = (Math.atan2(dy, dx) + Math.PI * 2) % Math.PI;
            directions[side]!.add(Math.round(angle * 10000));
          }
        }
      return super.tri(a, b, c, color, shade);
    }
  }
  parkedBike(new Tires());
  for (const wheel of directions) expect(wheel.size * 2).toBeGreaterThanOrEqual(14);
});
it('road saddle has a narrow nose and broad rear', () => {
  const root = buildSheetModel({ id: 'saddle', kind: 'part', part: 'saddle-post' });
  const mesh = root.getObjectByName('frame') as Mesh;
  const p = mesh.geometry.getAttribute('position');
  const pts = Array.from({ length: p.count }, (_, i) =>
    new Vector3().fromBufferAttribute(p, i),
  ).filter((v) => v.y >= BIKE.saddleTop[0] - 0.001 && v.z > 0.05);
  const mid = (Math.min(...pts.map((v) => v.z)) + Math.max(...pts.map((v) => v.z))) / 2;
  const width = (front: boolean) =>
    Math.max(...pts.filter((v) => (front ? v.z < mid : v.z > mid)).map((v) => Math.abs(v.x))) * 2;
  expect(width(true) / width(false)).toBeLessThan(0.5);
});
it('standing clears the seat and sprint commits farther forward', () => {
  const standing = seat({ effort: 'working', windUp: true, grip: 'hoods', lean: 0 });
  const sprint = seat({ effort: 'rivet', windUp: true, grip: 'drops', lean: 0 });
  expect(standing.rise).toBeGreaterThanOrEqual(0.11);
  expect(standing.slide).toBeGreaterThanOrEqual(0.12);
  expect(sprint.slide - standing.slide).toBeGreaterThanOrEqual(0.05);
});
it('far elbow retains a solid joint above and around the forearm origin', () => {
  const g = forearmLump(rigFor(0.5), { sides: 4, step: 2, hems: true }).build();
  const p = g.getAttribute('position');
  const crown = Array.from({ length: p.count }, (_, i) =>
    new Vector3().fromBufferAttribute(p, i),
  ).filter((v) => v.y > 0.015);
  expect(crown.length).toBeGreaterThan(0);
  expect(Math.max(...crown.map((v) => Math.hypot(v.x, v.z)))).toBeGreaterThan(0.025);
});
it.each([true, false])('bidon has a broad cap and a short nozzle (%s)', (near) => {
  const g = bottleLump(0xffffff, near).build();
  const p = g.getAttribute('position');
  const pts = Array.from({ length: p.count }, (_, i) => new Vector3().fromBufferAttribute(p, i));
  const cap = pts.filter((v) => v.y >= 0.15 && v.y < 0.175);
  expect(Math.max(...cap.map((v) => Math.hypot(v.x, v.z)))).toBeGreaterThanOrEqual(0.03);
  expect(new Box3().setFromPoints(pts).max.x).toBeGreaterThanOrEqual(0.036);
});
it('luggage end panels have uniform face normals and color', () => {
  const m = createRoundMoto(0.5).lean.getObjectByName('luggage') as Mesh;
  const g = m.geometry,
    p = g.getAttribute('position'),
    n = g.getAttribute('normal'),
    c = g.getAttribute('color');
  const z = Math.max(...Array.from({ length: p.count }, (_, i) => p.getZ(i)));
  const ids: number[] = [];
  for (let t = 0; t < g.index!.count; t += 3) {
    const tri = [0, 1, 2].map((k) => g.index!.getX(t + k));
    if (tri.every((i) => Math.abs(p.getZ(i) - z) < 1e-6)) ids.push(...tri);
  }
  expect(ids.length).toBeGreaterThanOrEqual(8);
  for (const i of ids) {
    expect(n.getZ(i)).toBeCloseTo(1, 5);
    expect(c.getX(i)).toBeCloseTo(c.getX(ids[0]!), 5);
  }
});
it('leaning puts the shoulders over the rail and the forearms level', () => {
  const j = personFigure('leaning', 0, 0, CROWD_BARRIER_TOP / PERSON_SCALE).joints;
  for (let i = 0; i < 2; i++) {
    expect(Math.abs(j.elbows[i]!.y - j.hands[i]!.y)).toBeLessThan(0.055);
    expect(j.shoulders[i]!.z).toBeLessThan(-0.25);
  }
});
it('clapping opposes broad palms rather than meeting fingertips', async () => {
  const { BODY, NEAR_PARTS, forearmLump, upperArmLump } = await import('./personParts');
  const f = personFigure('clapping', 0, 0, CROWD_BARRIER_TOP / PERSON_SCALE);
  const upper = upperArmLump({ skin: 0, shirt: 0, trousers: 0 }, NEAR_PARTS)
    .build()
    .getAttribute('position').count;
  const normals = [-1, 1].map((side, i) => {
    const local = forearmLump(0, 'open', side as -1 | 1, NEAR_PARTS)
      .build()
      .getAttribute('position');
    const ring = Array.from({ length: local.count }, (_, k) => k).filter(
      (k) => Math.abs(local.getY(k) - (-BODY.forearm + 0.025)) < 1e-6,
    );
    const hi = ring.reduce((a, b) => (local.getX(a) > local.getX(b) ? a : b)),
      lo = ring.reduce((a, b) => (local.getX(a) < local.getX(b) ? a : b));
    const p = f.geometry.getAttribute('position'),
      offset = f.joints.arms[i]![0] + upper;
    return new Vector3()
      .fromBufferAttribute(p, hi + offset)
      .sub(new Vector3().fromBufferAttribute(p, lo + offset))
      .normalize();
  });
  expect(normals[0]!.dot(normals[1]!)).toBeLessThan(-0.99);
  expect(normals[0]!.x).toBeGreaterThan(0.99);
  const p = f.geometry.getAttribute('position');
  for (const [start, end] of f.joints.arms) {
    const touching = Array.from({ length: end - start }, (_, k) =>
      new Vector3().fromBufferAttribute(p, start + k),
    ).filter((v) => Math.abs(v.x) < 0.001);
    expect(new Box3().setFromPoints(touching).getSize(new Vector3()).z).toBeGreaterThan(0.05);
  }
});
it('podium wave opens only the waving hand and restores the race grip', async () => {
  const { createRider } = await import('./actors');
  const { standUp, poseOnPodium } = await import('./podiumStage');
  const a = createRider(0, false, 'round', 0.5);
  const original = a.joints!.foreArms.map((n) => (n as Mesh).geometry);
  const restore = standUp(a);
  for (const side of [-1, 1] as const) {
    poseOnPodium(a, 'wave', 0, 0, side);
    a.joints!.foreArms.forEach((n, i) => {
      const g = (n as Mesh).geometry;
      if (i === (side === -1 ? 0 : 1)) {
        g.computeBoundingBox();
        expect(g.boundingBox!.max.x - g.boundingBox!.min.x).toBeGreaterThan(0.15);
        expect(g).not.toBe(original[i]);
        expect(Math.abs(new Vector3(0, 0, 1).applyQuaternion(n.quaternion).z)).toBeGreaterThan(0.8);
      } else expect(g).toBe(original[i]);
    });
  }
  restore();
  expect(a.joints!.foreArms.map((n) => (n as Mesh).geometry)).toEqual(original);
});
it('catalog includes complete vehicles, scenery and leaning with a barrier', async () => {
  const { MODEL_ENTRIES } = await import('./modelSheetPlan');
  for (const id of [
    'scenery-tractor-wagon-near',
    'vehicle-sedan',
    'vehicle-pickup',
    'vehicle-van',
    'vehicle-truck',
    'podium-platform',
    'leaning-with-barrier-near',
    'scenery-rural-house-near',
    'scenery-crowd-barrier-near',
  ]) {
    expect(
      MODEL_ENTRIES.some((e) => e.id === id),
      id,
    ).toBe(true);
  }
});

it('scenery sheets contain one selected LOD, without a duplicate near model', async () => {
  const { tractorWagonLump, tractorDriver } = await import('./props/farmKit');
  for (const far of [false, true]) {
    const root = buildSheetModel({ id: 'tractor', kind: 'scenery', part: 'tractorWagon', far });
    const { measureModel } = await import('./modelSheetModels');
    const expected =
      tractorWagonLump(!far).build().index!.count / 3 + tractorDriver(far).index!.count / 3;
    expect(measureModel(root).triangles).toBe(expected);
  }
});

it('actual far elbow shells overlap the upper-arm ends in standing, sprint and tuck', async () => {
  const { createRider } = await import('./actors');
  const { farParts } = await import('./riderFar');
  const a = createRider(0, false, 'round', 0.5);
  for (const pose of [
    { effort: 'working', windUp: true, grip: 'hoods', lean: 0 },
    { effort: 'rivet', windUp: true, grip: 'drops', lean: 0 },
    { effort: 'rivet', windUp: false, grip: 'drops', lean: 0 },
  ] as const) {
    for (let phase = 0; phase < 8; phase++) {
      a.pedal!((phase * Math.PI) / 4, pose);
      a.root.updateWorldMatrix(true, true);
      a.joints!.foreArms.forEach((node, i) => {
        const part = farParts(a).find((p) => p.node === node)!;
        const p = part.geometry.getAttribute('position'),
          idx = part.geometry.index!;
        const elbow = node.getWorldPosition(new Vector3());
        const upper = a.joints!.upperArms[i]!;
        const intoUpper = upper.getWorldPosition(new Vector3()).sub(elbow).normalize();
        const probe = node.worldToLocal(elbow.clone().addScaledVector(intoUpper, 0.015));
        const dir = probe.clone().normalize();
        const ray = new Ray(dir.clone().multiplyScalar(0.2), dir.clone().negate());
        let hitRadius = 0;
        for (let t = 0; t < idx.count; t += 3) {
          const v = (k: number) => new Vector3().fromBufferAttribute(p, idx.getX(t + k));
          const hit = ray.intersectTriangle(v(0), v(1), v(2), false, new Vector3());
          if (hit && hit.dot(dir) > 0) hitRadius = Math.max(hitRadius, hit.length());
        }
        expect(hitRadius).toBeGreaterThan(probe.length() + 0.005);
      });
    }
  }
});
