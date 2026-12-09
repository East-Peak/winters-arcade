import { expect, it } from 'vitest';
import { Vector3 } from 'three';
import { createRider } from './actors';
import { bodyLump, rigFor, RACER_STYLE, BIKE } from './riderRound';
const kit = { jersey: 0x4488bb, shorts: 0x222733, helmet: 0xffffff };
it('has a continuous lumbar center profile without a cleft or a pelvis ledge', () => {
  const p = bodyLump(kit, rigFor(0.5)).build().getAttribute('position');
  const back = Array.from({ length: p.count }, (_, i) => new Vector3().fromBufferAttribute(p, i))
    .filter((v) => Math.abs(v.x) < 1e-6 && v.z > 0.04 && v.y >= 0 && v.y < 0.4)
    .sort((a, b) => a.y - b.y);
  for (let i = 1; i < back.length - 1; i++) {
    const a = back[i - 1]!,
      b = back[i]!,
      c = back[i + 1]!;
    if (c.y - a.y < 1e-5) continue;
    const chord = a.z + ((c.z - a.z) * (b.y - a.y)) / (c.y - a.y);
    expect(chord - b.z).toBeLessThanOrEqual(0.015);
  }
  const vertices = Array.from({ length: p.count }, (_, i) =>
    new Vector3().fromBufferAttribute(p, i),
  );
  for (const v of back.filter((v) => v.y >= 0 && v.y < 0.06)) {
    const rim = vertices.filter((w) => Math.abs(w.y - v.y) < 0.002);
    expect(Math.max(...rim.map((w) => w.z)) - v.z).toBeLessThanOrEqual(0.015);
  }
  const hem = back.filter((v) => v.y >= 0.03 && v.y <= 0.05);
  const pelvis = back.filter((v) => v.y < 0.03);
  expect(
    Math.max(...pelvis.map((v) => v.z)) - Math.max(...hem.map((v) => v.z)),
  ).toBeLessThanOrEqual(0.02);
});
it('puts the wrists above both hoods and mirrors the contact points in all seated grips', () => {
  const a = createRider(kit, false, 'round', 0.5);
  for (const grip of ['hoods', 'drops'] as const)
    for (const effort of ['cruising', 'rivet'] as const) {
      a.pedal!(0, { grip, effort, windUp: false, lean: 0 });
      a.root.updateMatrixWorld(true);
      const ps = a.joints!.hands.map((n) => a.lean.worldToLocal(n.getWorldPosition(new Vector3())));
      expect(Math.abs(ps[0]!.x + ps[1]!.x)).toBeLessThan(0.005);
      expect(Math.abs(ps[0]!.y - ps[1]!.y)).toBeLessThan(0.005);
      expect(Math.abs(ps[0]!.z - ps[1]!.z)).toBeLessThan(0.005);
      if (grip === 'hoods') expect(ps[0]!.y - BIKE.hoodStart[0]).toBeGreaterThanOrEqual(0.035);
    }
});
it('keeps road shoes at 1.15 life size', () => expect(RACER_STYLE.shoe).toBe(1.15));
it('contains thigh roots and drapes the rear hem over the pelvis in every sampled pose', async () => {
  const { ConvexHull } = await import('three/addons/math/ConvexHull.js');
  const { labDefaults, riderView, POSES } = await import('../riderlab/labState');
  const { poseRider } = await import('./riderPose');
  const { Color } = await import('three');
  for (const name of POSES)
    for (const crank of [0, 90, 180, 270])
      for (const push of [0, 0.25, 0.5, 0.75, 1]) {
        const a = createRider(kit, false, 'round', 0.5),
          state = { ...labDefaults(), pose: name.id, crank: (crank * Math.PI) / 180 };
        const view = riderView(state);
        poseRider(a, view, 0, 0);
        a.pedal!((crank * Math.PI) / 180, {
          grip: view.grip ?? 'hoods',
          effort: view.effort,
          windUp: view.windUp,
          lean: 0,
          push,
        });
        a.root.updateMatrixWorld(true);
        const body = a.torso.getObjectByName('body') as import('three').Mesh;
        const p = body.geometry.getAttribute('position'),
          c = body.geometry.getAttribute('color');
        const vs = Array.from({ length: p.count }, (_, i) =>
          new Vector3().fromBufferAttribute(p, i),
        );
        const hull = new ConvexHull().setFromPoints(vs.filter((v) => v.y <= 0.12));
        for (const hip of a.joints!.hips)
          expect(
            hull.containsPoint(a.torso.worldToLocal(hip.getWorldPosition(new Vector3()))),
          ).toBe(true);
        for (const hip of a.joints!.hips) {
          const mesh = hip.children[0] as import('three').Mesh;
          const points = mesh.geometry.getAttribute('position');
          for (let i = 0; i < points.count; i++)
            if (Math.abs(points.getY(i)) < 1e-6) {
              const v = a.torso.worldToLocal(
                mesh.localToWorld(new Vector3().fromBufferAttribute(points, i)),
              );
              expect
                .soft(
                  hull.containsPoint(v),
                  `${name.id}/${crank}/${push}: thigh root ${v.toArray()}`,
                )
                .toBe(true);
            }
        }
        const jersey = new Color(a.dressed!.jersey);
        const rearHem = vs
          .filter((v, i) => v.y <= 0.04 && Math.abs(c.getX(i) - jersey.r) < 1e-5)
          .map((v) => v.clone().applyMatrix4(a.torso.matrix));
        const pelvis = vs
          .filter((v) => v.y <= 0)
          .map((v) => v.clone().applyMatrix4(a.torso.matrix));
        expect
          .soft(
            Math.max(...pelvis.map((v) => v.z)) - Math.max(...rearHem.map((v) => v.z)),
            `${name.id}/${crank}/${push}`,
          )
          .toBeLessThanOrEqual(0.020001);
      }
});
it('keeps palms above the hoods and both lever blades visible from either front quarter', async () => {
  const { Raycaster } = await import('three');
  const { FOREARM } = await import('./riderRound');
  const a = createRider(kit, false, 'round', 0.5);
  a.root.updateMatrixWorld(true);
  for (const fore of a.joints!.foreArms) {
    const mesh = fore as import('three').Mesh,
      p = mesh.geometry.getAttribute('position');
    for (let i = 0; i < p.count; i++)
      if (p.getY(i) < -FOREARM + 0.03 && p.getZ(i) <= 0.007) {
        const v = a.lean.worldToLocal(mesh.localToWorld(new Vector3().fromBufferAttribute(p, i)));
        expect(v.y).toBeGreaterThanOrEqual(BIKE.barClamp[0]);
      }
  }
  for (const cameraSide of [-1, 1])
    for (const handSide of [-1, 1]) {
      const target = a.lean.localToWorld(
        new Vector3(
          handSide * (0.18 - 0.072 * Math.tan(Math.PI / 18)),
          BIKE.barClamp[0] - 0.065,
          BIKE.barClamp[1] - 0.09,
        ),
      );
      const origin = target.clone().add(new Vector3(cameraSide * 2, 0.6, -2));
      const hits = new Raycaster(origin, target.clone().sub(origin).normalize()).intersectObjects(
        a.lean.children,
        true,
      );
      expect(hits.length).toBeGreaterThan(0);
      expect(hits[0]!.object.name).toBe('frame');
      expect(hits[0]!.point.distanceTo(target)).toBeLessThan(0.03);
    }
});

it('rounds the rear bib-to-thigh profile without an inward notch at the hip', () => {
  const a = createRider(kit, false, 'round', 0.5);
  a.root.updateMatrixWorld(true);
  const meshes = [
    a.joints!.body,
    ...a.joints!.hips.map((h) => h.children[0] as import('three').Mesh),
  ];
  const triangles = meshes.flatMap((mesh) => {
    const g = mesh.geometry,
      p = g.getAttribute('position'),
      ix = g.index!;
    const vertices = Array.from({ length: p.count }, (_, i) =>
      a.lean.worldToLocal(mesh.localToWorld(new Vector3().fromBufferAttribute(p, i))),
    );
    return Array.from({ length: ix.count / 3 }, (_, i) =>
      [0, 1, 2].map((k) => vertices[ix.getX(i * 3 + k)]!),
    );
  });
  const rearAt = (y: number) =>
    Math.max(
      ...triangles.flatMap((vs) =>
        vs.flatMap((v, i) => {
          const w = vs[(i + 1) % 3]!;
          if ((v.y - y) * (w.y - y) > 0 || Math.abs(w.y - v.y) < 1e-8) return [];
          return [v.z + ((w.z - v.z) * (y - v.y)) / (w.y - v.y)];
        }),
      ),
    );
  const hip = a.lean.worldToLocal(a.joints!.hips[0].getWorldPosition(new Vector3())).y;
  for (let y = hip - 0.04; y <= hip + 0.08; y += 0.005)
    expect((rearAt(y - 0.025) + rearAt(y + 0.025)) / 2 - rearAt(y)).toBeLessThanOrEqual(0.004);
});
