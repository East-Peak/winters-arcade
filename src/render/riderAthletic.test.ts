import { mkdirSync, writeFileSync } from 'node:fs';
import { Box3, Mesh, Vector3, type BufferGeometry } from 'three';
import { expect, it } from 'vitest';
import { createRider } from './actors';
import { farParts } from './riderFar';
import { thighLump, shinLump, shoeLump, helmetLump, rigFor, HELMET } from './riderRound';
import { buildSheetModel, measureModel } from './modelSheetModels';
import { MODEL_ENTRIES } from './modelSheetPlan';

// Intersect triangle edges with an actual cross-section plane, rather than inspecting radii inputs.
export function section(g: BufferGeometry, y: number): number[] {
  const p = g.getAttribute('position');
  const points: Vector3[] = [];
  const vertex = (i: number) => new Vector3().fromBufferAttribute(p, g.index ? g.index.getX(i) : i);
  for (let i = 0; i < (g.index?.count ?? p.count); i += 3) {
    const v = [vertex(i), vertex(i + 1), vertex(i + 2)];
    for (let e = 0; e < 3; e++) {
      const a = v[e]!,
        b = v[(e + 1) % 3]!;
      if (Math.abs(a.y - y) < 1e-7) points.push(a);
      if ((a.y - y) * (b.y - y) < 0) points.push(a.clone().lerp(b, (y - a.y) / (b.y - a.y)));
    }
  }
  expect(points.length).toBeGreaterThan(0);
  const s = new Box3().setFromPoints(points).getSize(new Vector3());
  return [s.x, s.z];
}
const kit = { jersey: 0x4488bb, shorts: 0x222733, helmet: 0xe8e4d6 };
for (const far of [false, true]) {
  it(`has quad-dominant cross sections with narrow joints, far=${far}`, () => {
    const rig = rigFor(0.5);
    const d = far ? { sides: 6, step: 2, hems: true, coarse: true } : {};
    const thigh = thighLump(kit, rig, d).build(),
      shin = shinLump(rig, d).build();
    const widths = [
      section(thigh, -rig.thigh * 0.3),
      section(shin, -rig.shin * 0.01),
      section(shin, -rig.shin * 0.28),
      section(shin, -rig.shin * 0.99),
    ];
    for (let axis = 0; axis < 2; axis++) {
      const [quad, knee, calf, ankle] = widths.map((w) => w[axis]!);
      expect(knee! / quad!).toBeGreaterThan(0.55);
      expect(knee! / quad!).toBeLessThan(0.72);
      expect(calf! / quad!).toBeGreaterThan(0.64);
      expect(calf! / quad!).toBeLessThan(0.78);
      expect(ankle! / quad!).toBeGreaterThan(0.34);
      expect(ankle! / quad!).toBeLessThan(0.46);
    }
  });
  it(`keeps bibs to the knee and a low shoe, far=${far}`, () => {
    const rig = rigFor(0.5),
      d = far ? { sides: 6, step: 2, hems: true } : {};
    const g = thighLump(kit, rig, d).build(),
      p = g.getAttribute('position'),
      c = g.getAttribute('color');
    let hem = 0;
    for (let i = 0; i < p.count; i++)
      if (
        (c.getX(i) < 0.08 && c.getY(i) < 0.08) ||
        (c.getX(i) > 0.3 && c.getY(i) > 0.3 && c.getZ(i) > 0.3)
      )
        hem = Math.max(hem, -p.getY(i) / rig.thigh);
    expect(hem).toBeGreaterThanOrEqual(0.75);
    expect(hem).toBeLessThanOrEqual(0.85);
    const shoe = shoeLump(rig, d).build();
    shoe.computeBoundingBox();
    const size = shoe.boundingBox!.getSize(new Vector3());
    expect(size.y / size.z).toBeGreaterThan(0.28);
    expect(size.y / size.z).toBeLessThan(0.35);
  });
  it(`has a compact wrapping helmet, far=${far}`, () => {
    const g = helmetLump(kit, far ? 6 : 20, far ? 4 : 1, true).build();
    g.computeBoundingBox();
    const b = g.boundingBox!,
      s = b.getSize(new Vector3());
    expect(s.z / s.x).toBeGreaterThan(1.15);
    expect(s.z / s.x).toBeLessThan(1.35);
    expect(b.max.z - 0.095).toBeLessThan(0.035);
    expect(HELMET.vents.filter((v) => v.z1 - v.z0 > 0.12).length).toBeGreaterThanOrEqual(5);
  });
}

it('exports production geometry for CPU previews when requested', () => {
  const out = process.env.RACER_PREVIEW;
  if (!out) return;
  mkdirSync(out, { recursive: true });
  const entries = MODEL_ENTRIES.filter(
    (e) =>
      e.kind === 'racer' ||
      (e.kind === 'part' && ['bike', 'bars-levers'].includes(e.part!)) ||
      e.id === 'podium-idle-0' ||
      e.id === 'roadside-cyclist-generic',
  );
  const measures = [];
  for (const e of entries) {
    const root = buildSheetModel(e);
    root.updateMatrixWorld(true);
    const meshes: unknown[] = [];
    root.traverseVisible((n) => {
      if (!(n instanceof Mesh) || n.name === 'blur') return;
      const g = n.geometry,
        p = g.getAttribute('position'),
        c = g.getAttribute('color');
      const positions = Array.from({ length: p.count }, (_, i) =>
        new Vector3().fromBufferAttribute(p, i).applyMatrix4(n.matrixWorld).toArray(),
      );
      meshes.push({
        positions,
        colors: c
          ? Array.from({ length: c.count }, (_, i) => [c.getX(i), c.getY(i), c.getZ(i)])
          : positions.map(() => [0.03, 0.03, 0.03]),
        indices: g.index ? Array.from(g.index.array) : Array.from({ length: p.count }, (_, i) => i),
      });
    });
    const m = measureModel(root);
    measures.push({ id: e.id, triangles: m.triangles });
    writeFileSync(`${out}/${e.id}.json`, JSON.stringify(meshes));
  }
  const a = createRider(0, false, 'round', 0.5);
  measures.push({
    id: 'far-parts',
    triangles: farParts(a).reduce((sum, p) => sum + (p.geometry.index?.count ?? 0) / 3, 0),
  });
  writeFileSync(`${out}/measures.json`, JSON.stringify(measures, null, 2));
});

it('retains equal leg lengths and bent knees through every riding pose', () => {
  const rows = [];
  for (const pose of ['hoods', 'drops', 'tuck', 'standing', 'sprint']) {
    const a = createRider(kit, false, 'round', 0.5),
      angles: number[] = [];
    for (let phase = 0; phase < 360; phase += 5) {
      a.torso.rotation.x = -0.95;
      a.pedal!((phase * Math.PI) / 180, {
        effort: pose === 'tuck' ? 'rivet' : 'cruising',
        grip: ['drops', 'tuck', 'sprint'].includes(pose) ? 'drops' : 'hoods',
        windUp: ['standing', 'sprint'].includes(pose),
        lean: 0,
      });
      a.root.updateMatrixWorld(true);
      for (const i of [0, 1] as const) {
        const j = a.joints!,
          h = j.hips[i].getWorldPosition(new Vector3()),
          k = j.knees[i].getWorldPosition(new Vector3()),
          f = j.ankles[i].getWorldPosition(new Vector3());
        const angle = (h.clone().sub(k).angleTo(f.clone().sub(k)) * 180) / Math.PI;
        angles.push(angle);
        expect(h.distanceTo(k) / k.distanceTo(f)).toBeCloseTo(0.45 / 0.44, 3);
      }
    }
    rows.push({ pose, min: Math.min(...angles), max: Math.max(...angles) });
  }
  if (process.env.RACER_PREVIEW)
    writeFileSync(`${process.env.RACER_PREVIEW}/angles.json`, JSON.stringify(rows, null, 2));
  for (const row of rows) {
    expect.soft(row.min, row.pose).toBeGreaterThan(68);
    expect.soft(row.min, row.pose).toBeLessThan(85);
    expect.soft(row.max, row.pose).toBeGreaterThan(138);
    expect.soft(row.max, row.pose).toBeLessThan(160);
  }
});

it('measures shared roadside legs and arms for every build, leg scale and pose at both LODs', async () => {
  const { BUILDS, LEGS, HEIGHTS, PERSON_POSES, POSES, lookOf, buildFigure } =
    await import('./personBody');
  const parts = await import('./personParts');
  const { BufferGeometry, Float32BufferAttribute, Matrix4 } = await import('three');
  const { quatFromDown } = await import('./riderRound');
  const clothes = { skin: 0xffaa77, shirt: kit.jersey, trousers: kit.shorts, cycling: false };
  for (const cycling of [false, true]) {
    clothes.cycling = cycling;
    for (const far of [false, true])
      for (const build of BUILDS)
        for (const legs of LEGS)
          for (const pose of PERSON_POSES)
            for (const height of HEIGHTS) {
              const d = far ? parts.FAR_PARTS : parts.NEAR_PARTS,
                rig = rigFor(0.5),
                length = rig.thigh * legs,
                shinLength = rig.shin * legs;
              const thigh = parts.thighLump(clothes, false, length, d).build(),
                shin = parts.shinLump(clothes, false, 0xffffff, shinLength, d).build();
              const figure = buildFigure(
                POSES[pose],
                { ...lookOf(0), long: false, build: 1, height: 1 },
                {
                  cycling,
                  far,
                  height,
                  physique: { ...build, name: `${build.name}-${legs}`, legs },
                },
              );
              const source = figure.geometry.getAttribute('position');
              const extract = (
                start: number,
                template: BufferGeometry,
                origin: Vector3,
                end: Vector3,
              ) => {
                const n = template.getAttribute('position').count,
                  g = new BufferGeometry();
                const frame = new Matrix4()
                  .compose(origin, quatFromDown(end.clone().sub(origin)), new Vector3(1, 1, 1))
                  .invert();
                g.setAttribute(
                  'position',
                  new Float32BufferAttribute(
                    Array.from({ length: n }, (_, i) =>
                      new Vector3()
                        .fromBufferAttribute(source, start + i)
                        .applyMatrix4(frame)
                        .toArray(),
                    ).flat(),
                    3,
                  ),
                );
                g.setIndex(Array.from(template.index!.array));
                return g;
              };
              // The merge retains the production part vertex order; recover the hip from its actual zero ring.
              const tp = thigh.getAttribute('position');
              const hip = new Vector3();
              let n = 0;
              const station = Array.from({ length: tp.count }, (_, i) => tp.getY(i)).sort(
                (a, b) => Math.abs(a) - Math.abs(b),
              )[0]!;
              for (let i = 0; i < tp.count; i++)
                if (Math.abs(tp.getY(i) - station) < 1e-7) {
                  hip.add(new Vector3().fromBufferAttribute(source, i));
                  n++;
                }
              hip.divideScalar(n);
              hip.addScaledVector(figure.joints.knees[0].clone().sub(hip).normalize(), station);
              const t = extract(0, thigh, hip, figure.joints.knees[0]);
              const sh = extract(tp.count, shin, figure.joints.knees[0], figure.joints.feet[0]);
              const quad = section(t, -length * 0.3),
                knee = section(sh, -shinLength * 0.01),
                calf = section(sh, -shinLength * 0.3),
                ankle = section(sh, -shinLength * 0.99);
              for (let axis = 0; axis < 2; axis++) {
                expect
                  .soft(knee[axis]! / quad[axis]!, `${pose}/${build.name}/${far}: knee`)
                  .toBeLessThan(0.74);
                // Shared 1.0 knee / 1.15 thigh, including the far mesh's faceting.
                expect.soft(knee[axis]! / quad[axis]!).toBeGreaterThan(0.54);
                expect.soft(calf[axis]! / quad[axis]!).toBeGreaterThan(0.6);
                expect.soft(ankle[axis]! / quad[axis]!).toBeGreaterThan(0.34);
                expect.soft(calf[axis]! / quad[axis]!).toBeLessThan(0.78);
                expect.soft(ankle[axis]! / quad[axis]!).toBeLessThan(0.46);
              }
              const upper = parts.upperArmLump(clothes, d).build(),
                fore = parts.forearmLump(clothes.skin, 'fist', 1, d).build();
              const start = figure.joints.arms[0][0];
              const actualUpper = extract(
                start,
                upper,
                figure.joints.shoulders[0],
                figure.joints.elbows[0],
              );
              // Exclude the hand: clapping articulates it independently at the wrist.
              const foreStart = start + upper.getAttribute('position').count,
                foreCount = (d.features ? 6 : 4) * d.limb;
              const fp = fore.getAttribute('position'),
                wrist = new Vector3();
              let wristCount = 0;
              for (let i = 0; i < foreCount; i++)
                if (Math.abs(fp.getY(i) + parts.BODY.wrist) < 1e-7) {
                  wrist.add(new Vector3().fromBufferAttribute(source, foreStart + i));
                  wristCount++;
                }
              wrist.divideScalar(wristCount);
              const sleeve = new BufferGeometry();
              sleeve.setAttribute(
                'position',
                new Float32BufferAttribute(Array.from(fp.array).slice(0, foreCount * 3), 3),
              );
              sleeve.setIndex(Array.from(fore.index!.array).filter((i) => i < foreCount));
              const actualFore = extract(foreStart, sleeve, figure.joints.elbows[0], wrist);
              const u = section(actualUpper, -parts.BODY.upperArm * 0.65),
                f = section(actualFore, -parts.BODY.wrist * 0.3),
                w = section(actualFore, -parts.BODY.wrist * 0.95);
              for (let axis = 0; axis < 2; axis++) {
                expect.soft(u[axis]!).toBeGreaterThan(f[axis]!);
                expect.soft(w[axis]!).toBeLessThan(f[axis]! * 0.8);
              }
              const torso = parts.torsoLump(clothes, d).build();
              const pelvisOrigin = hip.clone().setX(0),
                pitch = POSES[pose].pitch;
              const actualTorso = extract(
                figure.joints.surfaces.torso[0],
                torso,
                pelvisOrigin,
                pelvisOrigin.clone().add(new Vector3(0, -Math.cos(pitch), -Math.sin(pitch))),
              );
              const glute = section(actualTorso, 0);
              for (const axis of [0, 1])
                expect
                  .soft(glute[axis]! / quad[axis]!, `${build.name} glute ${axis}`)
                  .toBeGreaterThanOrEqual(1.1);
            }
  }
});

it('cups the hand around the hood instead of putting a round fist above it', async () => {
  const { forearmLump, FOREARM } = await import('./riderRound');
  const g = forearmLump(rigFor(0.5)).build(),
    p = g.getAttribute('position');
  const hand = new Box3();
  for (let i = 0; i < p.count; i++)
    if (p.getY(i) < -FOREARM - 0.012) hand.expandByPoint(new Vector3().fromBufferAttribute(p, i));
  expect(hand.max.z + hand.min.z).toBeGreaterThan(0.015);
  const palm = section(g, -FOREARM + 0.008 * rigFor(0.5).hand);
  expect(palm[0]).toBeGreaterThanOrEqual(0.08 * 1.3);
  expect(palm[0]).toBeLessThan(0.1 * 1.3);
});

it('keeps athletic mass in the actual racer and podium parts through all five poses and both LODs', async () => {
  const { standUp, poseOnPodium } = await import('./podiumStage');
  const a = createRider(kit, false, 'round', 0.5),
    rig = a.rig!,
    j = a.joints!;
  const metrics = [];
  for (const pose of ['hoods', 'drops', 'tuck', 'standing', 'sprint', 'podium']) {
    for (let phase = 0; phase < 360; phase += 30) {
      if (pose === 'podium') {
        standUp(a);
        poseOnPodium(a, 'cheer', phase / 180, 0, 1);
      } else
        a.pedal!((phase * Math.PI) / 180, {
          effort: pose === 'tuck' ? 'rivet' : 'cruising',
          grip: ['drops', 'tuck', 'sprint'].includes(pose) ? 'drops' : 'hoods',
          windUp: ['standing', 'sprint'].includes(pose),
          lean: 0,
        });
      for (const far of [false, true]) {
        const geometry = (node: import('three').Object3D): BufferGeometry =>
          far
            ? farParts(a).find((p) => p.node === node)!.geometry
            : node instanceof Mesh
              ? node.geometry
              : (node.children[0] as Mesh).geometry;
        const q = section(geometry(j.hips[0]), -rig.thigh * 0.3),
          k = section(geometry(j.knees[0]), -rig.shin * 0.01),
          c = section(geometry(j.knees[0]), -rig.shin * 0.28),
          ankle = section(geometry(j.knees[0]), -rig.shin * 0.99);
        const glute = section(
          far ? farParts(a).find((p) => p.node === a.torso)!.geometry : j.body.geometry,
          0,
        );
        const u = section(geometry(j.upperArms[0]), -0.31 * 0.7),
          f = section(geometry(j.foreArms[0]), -0.26 * 0.25),
          w = section(geometry(j.foreArms[0]), -0.26 * 0.8);
        for (let axis = 0; axis < 2; axis++) {
          expect(k[axis]! / q[axis]!).toBeGreaterThan(0.55);
          expect(k[axis]! / q[axis]!).toBeLessThan(0.72);
          expect(c[axis]! / q[axis]!).toBeGreaterThan(0.64);
          expect(c[axis]! / q[axis]!).toBeLessThan(0.78);
          expect(ankle[axis]! / q[axis]!).toBeLessThan(0.46);
          expect(glute[axis]! / q[axis]!).toBeGreaterThanOrEqual(1.05);
          expect(u[axis]!).toBeGreaterThan(f[axis]!);
          expect(w[axis]!).toBeLessThan(f[axis]! * 0.85);
        }
        if (phase === 0)
          metrics.push({
            pose,
            far,
            quad: q,
            knee: k,
            calf: c,
            ankle,
            glute,
            upperArm: u,
            forearm: f,
            wrist: w,
          });
      }
    }
  }
  if (process.env.RACER_PREVIEW)
    writeFileSync(
      `${process.env.RACER_PREVIEW}/cross-sections.json`,
      JSON.stringify(metrics, null, 2),
    );
});

it.each([false, true])(
  'builds five recessed dark channels into the helmet surface, far=%s',
  (far) => {
    const g = helmetLump(kit, far ? 6 : 20, far ? 4 : 1, true).build(),
      p = g.getAttribute('position'),
      c = g.getAttribute('color');
    const ring = [];
    for (let i = 0; i < p.count; i++)
      if (Math.abs(p.getZ(i) - 0.005) < 1e-6 && p.getY(i) > 0.06)
        ring.push({ x: p.getX(i), y: p.getY(i), dark: c.getX(i) + c.getY(i) + c.getZ(i) < 0.1 });
    ring.sort((a, b) => a.x - b.x);
    let groups = 0,
      previous = false;
    for (let i = 0; i < ring.length; i++) {
      const v = ring[i]!;
      if (v.dark && !previous) groups++;
      previous = v.dark;
      if (!v.dark) continue;
      const left = ring
          .slice(0, i)
          .reverse()
          .find((q) => !q.dark),
        right = ring.slice(i + 1).find((q) => !q.dark);
      expect(left).toBeDefined();
      expect(right).toBeDefined();
      const surface = left!.y + ((right!.y - left!.y) * (v.x - left!.x)) / (right!.x - left!.x);
      expect(surface - v.y).toBeGreaterThan(0.001);
    }
    expect(groups).toBe(5);
  },
);
