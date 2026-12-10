import { expect, it } from 'vitest';
import { Vector3 } from 'three';
import { createRider } from './actors';
import { rigFor, RACER_STYLES, BIKE, thighLump, shinLump } from './riderRound';
import { parseStyle } from './look';
import { farParts, FAR_TRIANGLE_LIMIT } from './riderFar';
import { measureModel, buildSheetModel } from './modelSheetModels';
import { MODEL_ENTRIES, viewsFor, raceSheetCamera } from './modelSheetPlan';
import { LANDSCAPE_RIG } from './camera';

it('defaults to toy and selects the preserved pro preset', () => {
  expect(parseStyle(new URLSearchParams(), true)).toBe('toy');
  expect(parseStyle(new URLSearchParams('style=pro'), true)).toBe('pro');
  expect(parseStyle(new URLSearchParams('style=toy'), true)).toBe('toy');
  expect(rigFor('pro').head).toBe(rigFor(0.5).head);
  expect(RACER_STYLES.toy.head).toBeGreaterThan(RACER_STYLES.pro.head);
  const toy = rigFor('toy'),
    pro = rigFor('pro');
  expect(toy.chunkX).toBeGreaterThan(pro.chunkX * 1.2);
  expect(toy.shoe).toBeGreaterThan(pro.shoe);
  expect(toy.hipX).toBeGreaterThan(pro.hipX);
});
it('puts the production perspective first on racers and a twelve-rider pack', () => {
  for (const e of MODEL_ENTRIES.filter((e) => e.kind === 'racer' || e.kind === 'pack'))
    expect(viewsFor(e)[0]).toBe('race-camera');
  const pack = MODEL_ENTRIES.find((e) => e.kind === 'pack')!;
  expect(buildSheetModel(pack).children).toHaveLength(12);
  const camera = raceSheetCamera(16 / 9);
  expect(camera.fov).toBe(LANDSCAPE_RIG.fov);
  expect(camera.position.toArray()).toEqual([0, LANDSCAPE_RIG.height, LANDSCAPE_RIG.back]);
});
for (const style of ['pro', 'toy'] as const) {
  it(`${style}: contacts, finite poses and budgets through both grips and push`, () => {
    const a = createRider(1, false, 'round', style);
    for (const grip of ['hoods', 'drops'] as const)
      for (const windUp of [false, true])
        for (const push of [0, 1])
          for (let phase = 0; phase < Math.PI * 2; phase += Math.PI / 6) {
            a.pedal!(phase, { grip, windUp, push, effort: windUp ? 'rivet' : 'cruising', lean: 0 });
            a.root.updateMatrixWorld(true);
            const local = (node: import('three').Object3D, point = new Vector3()) =>
              a.lean.worldToLocal(node.localToWorld(point));
            for (const i of [0, 1] as const) {
              const hand = local(a.joints!.hands[i]);
              const g = a.rig!.grips[grip];
              expect(
                hand.distanceTo(new Vector3(Math.sign(hand.x) * g[0], g[1], g[2])),
              ).toBeLessThan(1e-6);
              const ball = local(
                a.joints!.ankles[i],
                new Vector3(0, -0.0725 * a.rig!.shoe, -0.08 * a.rig!.shoe),
              );
              expect(ball.distanceTo(local(a.joints!.pedals[i]))).toBeLessThan(1e-6);
            }
            if (!windUp && !push) {
              const body = a.joints!.body;
              const p = body.geometry.getAttribute('position');
              let bottom = Infinity;
              for (let i = 0; i < p.count; i++)
                if (p.getY(i) <= 0.04)
                  bottom = Math.min(bottom, local(body, new Vector3().fromBufferAttribute(p, i)).y);
              expect(bottom).toBeCloseTo(BIKE.saddleTop[0] * a.rig!.bike, 5);
            }

            for (const link of a.joints!.links()) {
              expect(link.a.distanceTo(link.b), link.name).toBeLessThan(0.012);
              expect(link.a.toArray().every(Number.isFinite)).toBe(true);
            }
          }
    expect(measureModel(a.lean).triangles).toBeLessThanOrEqual(5924);
    expect(farParts(a).reduce((n, p) => n + p.geometry.index!.count / 3, 0)).toBeLessThanOrEqual(
      FAR_TRIANGLE_LIMIT,
    );
  });
}
it('toy shoulders sit higher than pro and visibly drop and rock on push', () => {
  const pro = createRider(1, false, 'round', 'pro');
  const toy = createRider(1, false, 'round', 'toy');
  const height = (a: typeof toy) => a.joints!.upperArms[0].getWorldPosition(new Vector3()).y;
  pro.pedal!(Math.PI / 2);
  toy.pedal!(Math.PI / 2);
  const rest = height(toy);
  expect(rest).toBeGreaterThan(height(pro) + 0.05);
  toy.pedal!(Math.PI / 2, { push: 1, effort: 'cruising', windUp: false, grip: 'hoods', lean: 0 });
  expect(height(toy)).toBeLessThan(rest - 0.03);
  expect(Math.abs(toy.torso.rotation.z)).toBeGreaterThan(0.03);
});

it('offers both named presets for every racer pose and pack', () => {
  for (const e of MODEL_ENTRIES.filter(
    (e) => (e.kind === 'racer' || e.kind === 'pack') && e.style !== 'pro',
  ))
    expect(MODEL_ENTRIES.some((p) => p.id === `${e.id}-pro` && p.style === 'pro')).toBe(true);
});

it('keeps both budgets for the seeded twelve-rider cast and does not cross-cache presets', async () => {
  const { appearanceForField } = await import('./riderAppearance');
  const looks = appearanceForField(Array.from({ length: 12 }, (_, i) => `rider-${i}`));
  for (const [i, look] of [...looks.values()].entries()) {
    const actors = ['pro', 'toy', 'pro'].map((style) =>
      createRider(i, false, 'round', style as 'pro' | 'toy', look),
    );
    for (const a of actors) {
      expect(measureModel(a.lean).triangles).toBeLessThanOrEqual(5924);
      expect(farParts(a).reduce((n, p) => n + p.geometry.index!.count / 3, 0)).toBeLessThanOrEqual(
        FAR_TRIANGLE_LIMIT,
      );
    }
    expect(actors[0]!.joints!.ankles[0].children[0]).not.toBe(
      actors[1]!.joints!.ankles[0].children[0],
    );
    expect(farParts(actors[0]!)[2]!.geometry).not.toBe(farParts(actors[1]!)[2]!.geometry);
    expect(farParts(actors[0]!)[2]!.geometry).toBe(farParts(actors[2]!)[2]!.geometry);
  }
});

for (const style of ['toy', 'pro'] as const)
  it(`${style} retains thigh over calf mass at both LODs`, () => {
    const rig = rigFor(style);
    for (const d of [{}, { sides: 6, step: 2, coarse: true, hems: true }]) {
      const thigh = thighLump({ jersey: 0xff0000, shorts: 0, helmet: 0xffffff }, rig, d)
        .build()
        .getAttribute('position');
      const shin = shinLump(rig, d).build().getAttribute('position');
      const width = (p: typeof thigh) =>
        Math.max(...Array.from({ length: p.count }, (_, i) => Math.abs(p.getX(i)))) * 2;
      expect(width(thigh)).toBeGreaterThan(width(shin) * 1.2);
    }
  });

it('keeps toy side panels on the outside of the boxy jersey at both LODs', async () => {
  const { bodyLump, kitAccent } = await import('./riderRound');
  const { Color, Mesh, MeshBasicMaterial, DoubleSide, Raycaster } = await import('three');
  const kit = { jersey: 0xff2255, shorts: 0x222222, helmet: 0xffffff };
  const accent = new Color(kitAccent(kit));
  for (const sides of [12, 6]) {
    const geometry = bodyLump(kit, rigFor('toy'), sides === 12 ? {} : { sides }).build();
    const mesh = new Mesh(geometry, new MeshBasicMaterial({ side: DoubleSide }));
    mesh.updateMatrixWorld(true);
    const p = geometry.getAttribute('position'),
      c = geometry.getAttribute('color'),
      ids = geometry.index!;
    let panels = 0;
    for (let i = 0; i < ids.count; i += 3) {
      const indices = [ids.getX(i), ids.getX(i + 1), ids.getX(i + 2)];
      if (
        !indices.every(
          (j) =>
            Math.abs(c.getX(j) - accent.r) < 1e-5 &&
            Math.abs(c.getY(j) - accent.g) < 1e-5 &&
            Math.abs(c.getZ(j) - accent.b) < 1e-5,
        )
      )
        continue;
      panels++;
      const center = indices
        .reduce((v, j) => v.add(new Vector3().fromBufferAttribute(p, j)), new Vector3())
        .multiplyScalar(1 / 3);
      const direction = new Vector3(-Math.sign(center.x), 0, 0);
      const ray = new Raycaster(center.clone().addScaledVector(direction, -2), direction);
      expect(ray.intersectObject(mesh)[0]!.point.distanceTo(center)).toBeLessThan(0.001);
    }
    expect(panels).toBeGreaterThan(10);
  }
});
