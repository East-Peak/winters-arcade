import { afterAll, expect, it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { Mesh, Ray, Vector3, type Object3D } from 'three';
import { createRider } from './actors';
import { BIKE } from './riderRound';
import { createRoundMoto } from './motoRound';
import { bodyLanguage } from './body';
import { SCENE_TORSO_PITCH } from './exertion';
import { farParts } from './riderFar';
import type { Posture } from './view';

const measurements: Record<string, unknown> = {};
afterAll(() => {
  if (process.env.MODEL_MEASURE_OUT)
    writeFileSync(
      `${process.env.MODEL_MEASURE_OUT}.contact-step2.json`,
      JSON.stringify(measurements, null, 2),
    );
});
function vertices(mesh: Mesh) {
  const p = mesh.geometry.getAttribute('position');
  return Array.from({ length: p.count }, (_, i) => new Vector3().fromBufferAttribute(p, i));
}
function hits(root: Object3D, origin: Vector3, direction = new Vector3(0, -1, 0)) {
  const ray = new Ray(origin, direction);
  const distances: number[] = [];
  root.traverseVisible((node) => {
    if (!(node instanceof Mesh)) return;
    const g = node.geometry,
      p = g.getAttribute('position');
    const v = (i: number) =>
      new Vector3()
        .fromBufferAttribute(p, g.index ? g.index.getX(i) : i)
        .applyMatrix4(node.matrixWorld);
    for (let i = 0; i < (g.index?.count ?? p.count); i += 3) {
      const hit = ray.intersectTriangle(v(i), v(i + 1), v(i + 2), false, new Vector3());
      if (hit) distances.push(hit.distanceTo(origin));
    }
  });
  return distances;
}
const poses: Record<string, Posture> = {
  seated: { effort: 'cruising', windUp: false, grip: 'hoods', lean: 0 },
  standing: { effort: 'working', windUp: true, grip: 'hoods', lean: 0 },
  sprint: { effort: 'rivet', windUp: true, grip: 'drops', lean: 0 },
  tuck: { effort: 'rivet', windUp: false, grip: 'drops', lean: 0 },
};
for (const push of [0.25, 0.5, 0.75, 1])
  poses[`push-${push}`] = { effort: 'cruising', windUp: false, grip: 'hoods', lean: 0, push };
it('places each sole on the pedal under its ball throughout a full crank revolution in every pose', () => {
  const actor = createRider(0, false, 'round', 0.5);
  const gaps: number[] = [],
    ballOffsets: number[] = [];
  for (const posture of Object.values(poses).flatMap((p) =>
    [0, -0.3, 0.3].map((lean) => ({ ...p, lean })),
  ))
    for (let deg = 0; deg < 360; deg += 5) {
      actor.pedal!((deg * Math.PI) / 180, posture);
      actor.root.updateWorldMatrix(true, true);
      actor.joints!.pedals.forEach((pedal, i) => {
        const ankle = actor.joints!.ankles[i]!;
        const center = pedal.getWorldPosition(new Vector3());
        const normal = new Vector3(0, 1, 0).transformDirection(ankle.matrixWorld);
        const origin = center.clone().addScaledVector(normal, 1);
        const shoe = hits(ankle, origin, normal.clone().negate());
        const platform = hits(pedal, origin, normal.clone().negate());
        expect(shoe.length).toBeGreaterThan(0);
        expect(platform.length).toBeGreaterThan(0);
        gaps.push(Math.min(...platform) - Math.max(...shoe));
        const local = ankle.worldToLocal(center.clone());
        ballOffsets.push(Math.abs(local.z - -0.08 * actor.rig!.shoe));
      });
    }
  measurements.soleGapWorldMm = [Math.min(...gaps) * 1000, Math.max(...gaps) * 1000];
  measurements.ballOffsetFigureMm = Math.max(...ballOffsets) * 1000;
  expect(Math.max(...gaps.map(Math.abs))).toBeLessThan(0.001);
  expect(Math.max(...ballOffsets)).toBeLessThan(0.001);
});
it('makes the saddle 260 mm long at figure scale without widening it', () => {
  const actor = createRider(0, false, 'round', 0.5);
  const p = vertices(actor.root.getObjectByName('frame') as Mesh).filter(
    (v) => v.y > BIKE.saddleTop[0] - 0.025 && v.z > 0.05,
  );
  const length =
    (Math.max(...p.map((v) => v.z)) - Math.min(...p.map((v) => v.z))) * actor.rig!.bike;
  measurements.saddleLengthFigureMm = length * 1000;
  expect(length).toBeCloseTo(0.26, 4);
  const width = (Math.max(...p.map((v) => v.x)) - Math.min(...p.map((v) => v.x))) * actor.rig!.bike;
  expect(width).toBeCloseTo(0.157617, 5);
  measurements.saddleWidthFigureMm = width * 1000;
});
for (const [name, posture] of Object.entries(poses))
  it(`supports the hips in ${name}, with intentional clearance only out of the saddle`, () => {
    const actor = createRider(0, false, 'round', 0.5);
    actor.pedal!(0, posture);
    actor.root.updateWorldMatrix(true, true);
    const frame = actor.root.getObjectByName('frame')!;
    const gaps: number[] = [];
    // Surface rays across the saddle, excluding the vertical rim. Positive means air, negative penetration.
    for (let x = -0.05; x <= 0.05; x += 0.01)
      for (let z = -0.09; z <= 0.09; z += 0.01) {
        const origin = actor.lean.localToWorld(
          new Vector3(x, 2, BIKE.saddleCenter[1] * actor.rig!.bike + z),
        );
        const saddle = hits(frame, origin),
          body = hits(actor.joints!.body, origin);
        if (saddle.length && body.length) gaps.push(Math.min(...saddle) - Math.max(...body));
      }
    // Include mesh vertices so a contact at a sharp low-poly corner cannot fall between grid rays.
    for (const v of vertices(actor.joints!.body)) {
      v.applyMatrix4(actor.joints!.body.matrixWorld);
      const origin = new Vector3(v.x, 10, v.z);
      const saddle = hits(frame, origin);
      if (saddle.length && 10 - Math.min(...saddle) > 1.4)
        gaps.push(v.y - (10 - Math.min(...saddle)));
    }
    const gap = Math.min(...gaps);
    measurements[`${name}HipGapWorldMm`] = gap * 1000;
    if (posture.windUp) {
      expect(gap).toBeGreaterThan(0.04);
      expect(gap).toBeLessThan(0.25);
    } else expect(Math.abs(gap)).toBeLessThan(0.004);
  });
it('keeps the moto pelvis narrower than the shoulders and resting on its seat', () => {
  const moto = createRoundMoto(0.5);
  const driver = moto.root.getObjectByName('driver') as Mesh;
  // The first loft is the pants seat, before the jacket and limbs in the merged driver.
  const p = vertices(driver).slice(0, 24);
  const width = Math.max(...p.map((v) => v.x)) - Math.min(...p.map((v) => v.x));
  const shoulders = vertices(driver)
    .slice(24, 184)
    .filter((v) => v.y > 1.25 && v.y < 1.4);
  const shoulderWidth =
    Math.max(...shoulders.map((v) => v.x)) - Math.min(...shoulders.map((v) => v.x));
  measurements.motoHipWidthFigureMm = width * 1000;
  measurements.motoHipShoulderRatio = width / shoulderWidth;
  expect.soft(width / shoulderWidth).toBeLessThan(0.7);
  moto.root.updateWorldMatrix(true, true);
  const origin = moto.lean.localToWorld(new Vector3(0, 2, 0.38));
  const bottom = Math.max(...hits(driver, origin));
  const top = Math.min(...hits(moto.root.getObjectByName('seat')!, origin));
  measurements.motoSeatGapWorldMm = (top - bottom) * 1000;
  expect(Math.abs(top - bottom)).toBeLessThan(0.004);
});
for (const name of ['front wheel', 'rear wheel'])
  it(`rounds the ${name} tread without narrowing it or adding more than 10% triangles`, () => {
    const moto = createRoundMoto(0.5);
    const tire = moto.root.getObjectByName(name)!.getObjectByName('tire') as Mesh;
    const p = vertices(tire);
    const width = Math.max(...p.map((v) => v.x)) - Math.min(...p.map((v) => v.x));
    const stations = [...new Set(p.map((v) => v.x))].sort((a, b) => a - b);
    const radii = stations.map((x) =>
      Math.max(...p.filter((v) => v.x === x).map((v) => Math.hypot(v.y, v.z))),
    );
    const crown = Math.max(...radii);
    const flatWidth = stations.filter((_, i) => Math.abs(radii[i]! - crown) < 1e-6);
    const plateau = Math.max(...flatWidth) - Math.min(...flatWidth);
    measurements[`${name}Profile`] = {
      width,
      stations,
      radii,
      plateau,
      triangles: tire.geometry.index!.count / 3,
    };
    const bottom = Math.min(...p.map((v) => v.y)) + tire.parent!.position.y;
    expect(Math.abs(bottom)).toBeLessThan(1e-6);
    expect(plateau / width).toBeLessThan(0.05);
    expect(width).toBeCloseTo(name === 'front wheel' ? 0.2688 : 0.4032, 5);
    expect(tire.geometry.index!.count / 3).toBeLessThanOrEqual(176);
    expect(crown - radii[0]!).toBeGreaterThan(0.05);
    // Elliptical tube profile rather than a chamfered rectangular tire.
    for (const v of p) {
      const radial = Math.hypot(v.y, v.z);
      const ellipse = (v.x / (width / 2)) ** 2 + ((radial - (crown - 0.065)) / 0.065) ** 2;
      expect(ellipse).toBeCloseTo(1, 4);
    }
  });

it('keeps shoes attached, hips supported and hands on grips through production nod/standing poses and both shoe LODs', () => {
  const summary: Record<string, number[]> = {};
  for (const style of [0, 0.5, 1]) {
    const actor = createRider(0, false, 'round', style);
    const rig = actor.rig!,
      joints = actor.joints!;
    const scale = actor.lean.scale.x;
    const frame = actor.root.getObjectByName('frame')!;
    const gaps: number[] = [];
    for (const posture of Object.values(poses))
      for (let step = 0; step < 24; step++) {
        const angle = (step * Math.PI) / 12;
        const motion = bodyLanguage(posture.effort, posture.windUp, step / 15, 0);
        actor.torso.rotation.x = SCENE_TORSO_PITCH - motion.rise * 2.2 + motion.nod;
        actor.pedal!(angle, posture);
        actor.root.updateWorldMatrix(true, true);
        const bottom = vertices(joints.body)
          .filter((v) => v.y <= 0.04)
          .map((v) => v.applyMatrix4(joints.body.matrixWorld))
          .sort((a, b) => a.y - b.y)[0]!;
        const origin = new Vector3(bottom.x, 10, bottom.z);
        const saddle = hits(frame, origin);
        expect(saddle.length).toBeGreaterThan(0);
        const saddleTop = actor.lean.localToWorld(
          new Vector3(0, BIKE.saddleTop[0] * rig.bike, 0),
        ).y;
        const gap = bottom.y - (posture.windUp ? saddleTop : 10 - Math.min(...saddle));
        gaps.push(gap / scale);
        if (posture.windUp) {
          // The lowest pelvis vertex can be ahead of the saddle nose in a sprint.
          // Check actual overlapping surfaces, not its height above an infinite seat plane.
          for (const x of [-0.035, 0, 0.035])
            for (const z of [-0.08, 0, 0.08]) {
              const probe = actor.lean.localToWorld(
                new Vector3(x, 10, BIKE.saddleCenter[1] * rig.bike + z),
              );
              const bodyHits = hits(joints.body, probe);
              if (bodyHits.length) {
                const underside = probe.y - Math.max(...bodyHits);
                expect(underside - saddleTop).toBeGreaterThan(0.015 * scale);
              }
            }
          expect(gap / scale).toBeLessThanOrEqual(0.12001);
        } else expect(gap / scale).toBeCloseTo(0, 5);
        for (const i of [0, 1] as const) {
          const target = new Vector3(...rig.grips[posture.grip]);
          target.x *= i === 0 ? -1 : 1;
          actor.lean.localToWorld(target);
          expect(joints.hands[i].getWorldPosition(new Vector3()).distanceTo(target)).toBeLessThan(
            0.001,
          );
          const pedal = joints.pedals[i].getWorldPosition(new Vector3());
          const normal = new Vector3(0, 1, 0).transformDirection(joints.ankles[i].matrixWorld);
          const start = pedal.clone().addScaledVector(normal, 1);
          const near = hits(joints.ankles[i], start, normal.clone().negate());
          const platform = hits(
            joints.pedals[i].getObjectByName('pedal')!,
            start,
            normal.clone().negate(),
          );
          expect(near.length).toBeGreaterThan(0);
          expect(Math.min(...platform) - Math.max(...near)).toBeCloseTo(0, 5);
          const far = farParts(actor).find((p) => p.node === joints.ankles[i])!;
          const mesh = new Mesh(far.geometry);
          mesh.matrixWorld.copy(far.node.matrixWorld);
          const distant = hits(mesh, start, normal.clone().negate());
          expect(distant.length).toBeGreaterThan(0);
          expect(Math.min(...platform) - Math.max(...distant)).toBeCloseTo(0, 5);
        }
      }
    summary[String(style)] = [Math.min(...gaps), Math.max(...gaps)];
  }
  measurements.animatedHipGapFigure = summary;
});

it('keeps each changed part within ten percent of its original triangle budget', () => {
  const actor = createRider(0, false, 'round', 0.5),
    moto = createRoundMoto(0.5);
  const count = (mesh: Mesh) =>
    (mesh.geometry.index?.count ?? mesh.geometry.getAttribute('position').count) / 3;
  const rows = {
    frame: count(actor.root.getObjectByName('frame') as Mesh),
    shoe: count(actor.joints!.ankles[0].children[0] as Mesh),
    pedal: count(actor.joints!.pedals[0].getObjectByName('pedal') as Mesh),
    driver: count(moto.root.getObjectByName('driver') as Mesh),
    tire: count(moto.root.getObjectByName('front wheel')!.getObjectByName('tire') as Mesh),
  };
  measurements.triangles = rows;
  expect(rows).toMatchObject({ frame: 572, shoe: 128, pedal: 48, driver: 864 });
  expect(rows.tire).toBeGreaterThanOrEqual(144);
  expect(rows.tire).toBeLessThanOrEqual(176);
});
