import { writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { Box3, BufferAttribute, BufferGeometry, Quaternion, Ray, Triangle, Vector3 } from 'three';
import {
  BUILDS,
  HEIGHTS,
  LEGS,
  PERSON_POSES,
  PERSON_SCALE as S,
  personFigure,
  POSES,
} from './personBody';
import { BODY, FAR_PARTS, NEAR_PARTS, forearmLump, upperArmLump } from './personParts';
import { cheering, posedAt, reaching } from './props/motionKit';
import { CROWD_BARRIER_TOP } from './props/person';
import { crowdBarrierLump } from './props/streetKit';
import { tractorWagonLump } from './props/farmKit';
import { MODEL_ENTRIES } from './modelSheetPlan';
import { buildSheetModel, measureModel } from './modelSheetModels';

const top = CROWD_BARRIER_TOP / S;
const steps = Array.from({ length: 41 }, (_, i) => i / 40);
const vertex = (p: BufferAttribute, i: number) => new Vector3().fromBufferAttribute(p, i);
function handIds(far: boolean, side: number, start: number, fist = false) {
  const d = far ? FAR_PARTS : NEAR_PARTS;
  const upper = upperArmLump({ skin: 0, shirt: 0, trousers: 0 }, d).build();
  const fore = forearmLump(0, fist ? 'fist' : 'open', side as -1 | 1, d).build();
  const p = fore.getAttribute('position');
  const offset = start + upper.getAttribute('position').count;
  return Array.from({ length: p.count }, (_, i) => i)
    .filter((i) => p.getY(i) < -BODY.wrist - 0.001)
    .map((i) => offset + i);
}
function underside(g: BufferGeometry, x: number, z: number, range: readonly [number, number]) {
  const p = g.getAttribute('position') as BufferAttribute;
  const idx = g.index!;
  const ray = new Ray(new Vector3(x, 10, z), new Vector3(0, -1, 0));
  const hits: number[] = [];
  for (let i = 0; i < idx.count; i += 3) {
    const ids = [idx.getX(i), idx.getX(i + 1), idx.getX(i + 2)];
    if (ids.some((i) => i < range[0] || i >= range[1])) continue;
    const hit = ray.intersectTriangle(
      vertex(p, ids[0]!),
      vertex(p, ids[1]!),
      vertex(p, ids[2]!),
      false,
      new Vector3(),
    );
    if (hit) hits.push(hit.y);
  }
  return Math.min(...hits);
}
const rails = [true, false].map((near) => crowdBarrierLump(near).build().scale(1, -1, 1));
function railGaps(
  g: BufferGeometry,
  joints: ReturnType<typeof personFigure>['joints'],
  far: boolean,
  height = 1,
) {
  const rail = rails[far ? 1 : 0]!;
  const radius = far ? 0.045 : 0.034;
  return joints.hands.map((h, i) => {
    const gaps: number[] = [];
    for (const dx of [-0.025, 0, 0.025])
      for (let k = -7; k <= 7; k++) {
        const dz = (k * radius) / 8;
        const railTop = -underside(rail, dz, 1.25 + dx, [0, rail.getAttribute('position').count]);
        const palm =
          underside(g, h.x + dx / height, (-0.42 + dz) / height, joints.arms[i]!) * height;
        if (Number.isFinite(palm)) gaps.push(palm - railTop);
      }
    return Math.min(...gaps);
  });
}
function measurements() {
  return PERSON_POSES.flatMap((pose) =>
    [false, true].map((far) => {
      const { geometry: g, joints: j } = personFigure(pose, 0, 0, top, far);
      const p = g.getAttribute('position') as BufferAttribute;
      const hands = j.arms.map((r, i) =>
        handIds(far, i ? 1 : -1, r[0], POSES[pose].arms[i]!.hand === 'fist').map((k) =>
          vertex(p, k),
        ),
      );
      return {
        pose,
        far,
        sole: g.boundingBox!.min.y * S,
        hands: j.hands.map((h) => h.toArray().map((v) => v * S)),
        headClearance: Math.min(...hands.flat().map((v) => v.distanceTo(j.head))) * S,
        clapGap:
          (Math.min(...hands[1]!.map((v) => v.x)) - Math.max(...hands[0]!.map((v) => v.x))) * S,
        rail: pose === 'leaning' ? railGaps(g, j, far).map((v) => v * S) : null,
        eyePitch: (POSES[pose].pitch * 0.3 * 180) / Math.PI,
        triangles: g.index!.count / 3,
      };
    }),
  );
}
it('records every roadside catalog entry and preserves its triangle budget', () => {
  const rows = MODEL_ENTRIES.filter(
    (e) => !e.barrier && ['person', 'podium', 'broken', 'tractor', 'parked'].includes(e.kind),
  ).map((e) => {
    const row = { id: e.id, ...measureModel(buildSheetModel(e)) };
    const shirts = e.far ? [336, 328, 336, 328, 336, 328] : [1490, 1624, 1530, 1560, 1554, 1600];
    const baseline =
      e.kind === 'person'
        ? shirts[e.shirt ?? 0]! + (e.pose === 'offering' ? (e.far ? 32 : 72) : 0)
        : e.kind === 'podium'
          ? 2658
          : e.kind === 'broken'
            ? 3772
            : e.kind === 'tractor'
              ? e.far
                ? 336
                : 1554
              : e.part === 'wall'
                ? 446
                : 446;
    expect(row.triangles, e.id).toBeGreaterThanOrEqual(baseline * 0.9);
    expect(row.triangles, e.id).toBeLessThanOrEqual(baseline * (e.kind === 'podium' ? 1.25 : 1.1));
    return row;
  });
  if (process.env.CAST_MEASURE_OUT)
    writeFileSync(
      process.env.CAST_MEASURE_OUT,
      JSON.stringify(
        {
          poses: measurements(),
          catalog: rows,
          tractorTriangles: [true, false].map(
            (near) => tractorWagonLump(near).build().index!.count / 3,
          ),
        },
        null,
        2,
      ),
    );
  expect(rows.length).toBe(191);
});
it('plants near and far spectator soles on the ground', () => {
  for (const pose of PERSON_POSES)
    for (const far of [false, true]) {
      const { geometry } = personFigure(pose, 0, 0, top, far);
      expect(Math.abs(geometry.boundingBox!.min.y * S), `${pose}/${far}`).toBeLessThan(1e-6);
    }
});
it('clapping hands meet without crossing the midline throughout the loop', () => {
  for (const physique of BUILDS) {
    const f = personFigure('clapping', 0, 0, top, false, physique);
    const g = cheering('clapping', 0, 0, top, physique);
    for (const w of steps) {
      const p = new BufferAttribute(posedAt(g, 1, w), 3);
      const left = handIds(false, -1, f.joints.arms[0][0]).map((i) => p.getX(i));
      const right = handIds(false, 1, f.joints.arms[1][0]).map((i) => p.getX(i));
      const gap = Math.min(...right) - Math.max(...left);
      expect(gap, `${physique.name}/${w}`).toBeGreaterThanOrEqual(-1e-5);
      if (!w) expect(gap).toBeLessThan(0.002);
    }
  }
});
it('keeps leaning palms supported at every build, height, LOD and reaction phase', () => {
  for (const build of BUILDS)
    for (const legs of LEGS)
      for (const height of HEIGHTS)
        for (const far of [false, true]) {
          const physique = { ...build, legs, name: `${build.name}-${legs}` };
          const f = personFigure('leaning', 0, 0, top, far, physique, height);
          for (const gap of railGaps(f.geometry, f.joints, far, height))
            expect(Math.abs(gap)).toBeLessThan(1e-6);
          if (far) continue; // Production far geometry is static.
          const g = cheering('leaning', 0, 0, top, physique, height);
          const base = g.getAttribute('position');
          for (const w of steps) {
            const p = new BufferAttribute(posedAt(g, 1, w), 3);
            let drift = 0;
            for (const [start, end] of f.joints.arms)
              for (let i = start; i < end; i++) {
                drift = Math.max(
                  drift,
                  Math.abs(p.getX(i) - base.getX(i)),
                  Math.abs(p.getY(i) - base.getY(i)),
                  Math.abs(p.getZ(i) - base.getZ(i)),
                );
              }
            expect(drift).toBe(0);
            expect(Math.floor(g.getAttribute('motion').getW(0) / 10)).not.toBe(0);
          }
        }
});
it('keeps the feed hand below the shoulder throughout its reach', () => {
  const f = personFigure('offering', 0, 0, top);
  const g = reaching(0, 0, top);
  const ids = handIds(false, 1, f.joints.arms[1][0], true);
  for (const w of steps) {
    const p = new BufferAttribute(posedAt(g, w), 3);
    const center = ids
      .reduce((v, i) => v.add(vertex(p, i)), new Vector3())
      .divideScalar(ids.length);
    expect(center.y - f.joints.shoulders[1].y).toBeLessThan(0.02);
  }
});

it('keeps hands outside the head and forearms outside the torso during reactions', () => {
  for (const pose of PERSON_POSES)
    for (const physique of BUILDS) {
      const f = personFigure(pose, 0, 0, top, false, physique);
      const g =
        pose === 'offering' ? reaching(0, 0, top, physique) : cheering(pose, 0, 0, top, physique);
      const index = g.index!;
      const base = g.getAttribute('position') as BufferAttribute;
      // Segment/triangle crossings through the actual trunk; socket overlap at the shoulder is intentional.
      const triangles: Vector3[][] = [];
      for (let k = 0; k < index.count; k += 3) {
        const ids = [index.getX(k), index.getX(k + 1), index.getX(k + 2)];
        if (ids.every((i) => i >= f.joints.surfaces.torso[0] && i < f.joints.surfaces.torso[1]))
          triangles.push(ids.map((i) => vertex(base, i)));
      }
      for (const w of steps) {
        const p = new BufferAttribute(posedAt(g, w, w), 3);
        const headBox = new Box3();
        for (let i = f.joints.surfaces.head[0]; i < f.joints.surfaces.head[1]; i++)
          headBox.expandByPoint(vertex(p, i));
        for (const side of [0, 1] as const) {
          // The actual head's full bounds (including hair/ears), conservatively tested against
          // every vertex of both upper and lower arms rather than an idealized skull ellipsoid.
          const [armStart, armEnd] = f.joints.arms[side];
          let headClearance = Infinity;
          for (let i = armStart; i < armEnd; i++)
            headClearance = Math.min(headClearance, headBox.distanceToPoint(vertex(p, i)));
          expect(headClearance, `whole arm/head ${pose}/${physique.name}/${w}`).toBeGreaterThan(
            0.005,
          );
          const ids = handIds(
            false,
            side ? 1 : -1,
            f.joints.arms[side][0],
            POSES[pose].arms[side].hand === 'fist',
          );
          for (const id of ids) {
            const v = vertex(p, id);

            // Sample the actual forearm, including its hand silhouette, against the trunk.
            const pivot = f.joints.shoulders[side];
            const axis = vertex(
              g.getAttribute('motionTurn') as BufferAttribute,
              f.joints.arms[side][0],
            );
            const angle = axis.length() * w * (pose === 'clapping' ? w : 1);
            const end = f.joints.elbows[side]
              .clone()
              .sub(pivot)
              .applyQuaternion(new Quaternion().setFromAxisAngle(axis.normalize(), angle))
              .add(pivot);
            const upper = pivot.clone().sub(end);
            const upperLength = upper.length();
            const upperRay = new Ray(end, upper.normalize());
            for (const tri of triangles) {
              const hit = upperRay.intersectTriangle(
                tri[0]!,
                tri[1]!,
                tri[2]!,
                false,
                new Vector3(),
              );
              if (hit)
                expect(
                  hit.distanceTo(end),
                  `upper/torso ${pose}/${physique.name}/${w}`,
                ).toBeGreaterThan(upperLength - 0.1);
            }
            const direction = end.clone().sub(v);
            const length = direction.length();
            const ray = new Ray(v, direction.normalize());
            for (const tri of triangles) {
              const hit = ray.intersectTriangle(tri[0]!, tri[1]!, tri[2]!, false, new Vector3());
              if (hit)
                expect(hit.distanceTo(v), `torso ${pose}/${physique.name}/${w}`).toBeGreaterThan(
                  length + 0.001,
                );
            }
          }
        }
      }
    }
});

it('seats the tractor driver on the cushion, soles on deck, hands at the wheel', async () => {
  const { tractorDriverFigure, TRACTOR_SEAT } = await import('./props/farmKit');
  for (const far of [false, true]) {
    const f = tractorDriverFigure(far);
    const seat = underside(f.geometry, 0, 0, f.joints.surfaces.torso) + TRACTOR_SEAT.footY;
    const foot = f.geometry.boundingBox!.min.y + TRACTOR_SEAT.footY;
    // The lowest pelvis surface, checked below, supports the tilted body; its center can sit higher.
    expect(seat).toBeGreaterThanOrEqual(1.56 - 1e-6);
    expect(seat - 1.56).toBeLessThan(0.03);
    expect(Math.abs(foot - 1.14)).toBeLessThan(0.002);
    for (const h of f.joints.hands) {
      // Tractor faces +z; driver local -z is turned by PI. Steering disk center in tractor units.
      const radius = Math.hypot(h.x, -h.z + TRACTOR_SEAT.x - 0.03);
      expect(Math.abs(radius - 0.19)).toBeLessThan(0.02);
      expect(Math.abs(h.y + TRACTOR_SEAT.footY - 1.77)).toBeLessThan(0.03);
    }
  }
});

it('retains a leaning reaction without lifting the supported body', () => {
  const f = personFigure('leaning', 0, 0, top);
  const g = cheering('leaning', 0, 0, top);
  const a = posedAt(g, 1, 0),
    b = posedAt(g, 1, 1);
  const [start, end] = f.joints.surfaces.head;
  let movement = 0;
  for (let i = start * 3; i < end * 3; i++) movement = Math.max(movement, Math.abs(a[i]! - b[i]!));
  expect(movement).toBeGreaterThan(0.002);
});

it('places each production feed hand at the asphalt edge at full reach', async () => {
  const { loadTrack } = await import('../track');
  const { pieces } = await import('../track/course');
  const { toWorld } = await import('../track/query');
  const { withRunOut } = await import('./runout');
  const { createTerrainField } = await import('./terrainField');
  const { sceneryFor } = await import('./sceneryRecipes');
  const { planFeedZone, HANDLER_GAP } = await import('./feedZone');
  const { ASPHALT_EDGE } = await import('./armMesh');
  const { placeSeed } = await import('./props/person');
  const { physiqueOf } = await import('./personBody');
  const track = withRunOut(loadTrack('winters'));
  const field = createTerrainField(track);
  const [feed] = pieces(track.course, 'feed');
  const plan = planFeedZone(track, field, sceneryFor(track.course), feed!.handUp);
  for (const h of plan.handlers) {
    const at = toWorld(track, h.s, h.lateral);
    const seed = (h as { seed?: number }).seed ?? placeSeed(at.x, at.z);
    const { physique, height } = physiqueOf(seed);
    const f = personFigure('offering', h.shirt, h.bottle, top, false, physique);
    const g = reaching(h.shirt, h.bottle, top, physique);
    const axis = vertex(g.getAttribute('motionTurn') as BufferAttribute, f.joints.arms[1][0]);
    const angle = axis.length();
    const hand = f.joints.hands[1]
      .clone()
      .sub(f.joints.shoulders[1])
      .applyQuaternion(new Quaternion().setFromAxisAngle(axis.normalize(), angle))
      .add(f.joints.shoulders[1]);
    const gap = h.lateral + hand.z * S * height - ASPHALT_EDGE;
    expect(Math.abs(gap - HANDLER_GAP)).toBeLessThan(0.002);
  }
});

it('holds both broken-bike stubs without moving the protected head appearance', async () => {
  const { brokenBikeRider, bikeHalves } = await import('./brokenBike');
  const { PropBuilder } = await import('./props/propKit');
  const b = new PropBuilder();
  const joints = brokenBikeRider(b, 'generic');
  const halves = bikeHalves(null);
  [halves.rear, halves.front].forEach((half, i) => {
    const h = joints.hands[i]!;
    const world = new Vector3(-h.x * S, h.y * S, -h.z * S);
    expect(world.distanceTo(new Vector3(...half.hand))).toBeLessThan(1e-6);
  });
});

it('keeps the bottle attached rigidly through the whole reaching loop', async () => {
  const { bottleLump } = await import('./props/feedKit');
  for (const physique of BUILDS) {
    const f = personFigure('offering', 0, 0, top, false, physique);
    const g = reaching(0, 0, top, physique);
    const start =
      g.getAttribute('position').count - bottleLump(0, true).build().getAttribute('position').count;
    const hand = handIds(false, 1, f.joints.arms[1][0], true)[0]!;
    const rest = g.getAttribute('position') as BufferAttribute;
    for (const w of steps) {
      const p = new BufferAttribute(posedAt(g, w), 3);
      for (let i = start; i < p.count; i++) {
        expect(vertex(p, hand).distanceTo(vertex(p, i))).toBeCloseTo(
          vertex(rest, hand).distanceTo(vertex(rest, i)),
          5,
        );
      }
    }
  }
});

it('keeps podium soles supported except for the intentional cheer hop', async () => {
  const { createRider } = await import('./actors');
  const { standUp, poseOnPodium } = await import('./podiumStage');
  const { Mesh } = await import('three');
  for (const mood of ['idle', 'wave', 'cheer'] as const)
    for (const waving of [-1, 1] as const) {
      const actor = createRider(0, false, 'round', 0.5);
      standUp(actor);
      for (const w of steps) {
        const t = w * 8;
        poseOnPodium(actor, mood, t, 0, waving);
        actor.root.updateWorldMatrix(true, true);
        const headBox = new Box3().setFromObject(actor.joints!.head);
        let clearance = Infinity;
        for (const limb of [...actor.joints!.upperArms, ...actor.joints!.foreArms])
          limb.traverse((n) => {
            if (!(n instanceof Mesh)) return;
            const p = n.geometry.getAttribute('position');
            for (let i = 0; i < p.count; i++)
              clearance = Math.min(
                clearance,
                headBox.distanceToPoint(
                  new Vector3().fromBufferAttribute(p, i).applyMatrix4(n.matrixWorld),
                ),
              );
          });
        expect(clearance, `${mood}/${waving}/${t}`).toBeGreaterThan(0.005);
        const hop = mood === 'cheer' ? Math.abs(Math.sin(t * 5)) * 0.09 : 0;
        for (const ankle of actor.joints!.ankles) {
          let bottom = Infinity;
          ankle.traverse((n) => {
            if (!(n instanceof Mesh)) return;
            const p = n.geometry.getAttribute('position');
            for (let i = 0; i < p.count; i++)
              bottom = Math.min(
                bottom,
                new Vector3().fromBufferAttribute(p, i).applyMatrix4(n.matrixWorld).y,
              );
          });
          expect(Math.abs(bottom - hop)).toBeLessThan(1e-6);
        }
      }
    }
});

it('meets the faceted production rail surface, not its nominal tube radius', async () => {
  const { crowdBarrierLump } = await import('./props/streetKit');
  for (const far of [false, true]) {
    const rail = crowdBarrierLump(!far).build();
    // Reflect to reuse the lowest-hit probe as a highest-hit probe, away from posts/slats.
    rail.scale(1, -1, 1);
    const railTop = -underside(rail, 0, 1.25, [0, rail.getAttribute('position').count]);
    const f = personFigure('leaning', 0, 0, top, far);
    for (const [i, h] of f.joints.hands.entries()) {
      const palm = underside(f.geometry, h.x, -0.42, f.joints.arms[i]!);
      expect(palm - railTop).toBeGreaterThan(-1e-6);
      expect(palm - railTop).toBeLessThan(0.02);
    }
  }
});

it('does not sink a sloping palm through the rail beside its center contact', async () => {
  const { crowdBarrierLump } = await import('./props/streetKit');
  for (const far of [false, true]) {
    const rail = crowdBarrierLump(!far).build();
    rail.scale(1, -1, 1);
    const f = personFigure('leaning', 0, 0, top, far);
    const radius = far ? 0.045 : 0.034;
    for (const [i, h] of f.joints.hands.entries()) {
      for (const dx of [-0.025, 0, 0.025])
        for (let k = -7; k <= 7; k++) {
          const dz = (k * radius) / 8;
          const railTop = -underside(rail, dz, 1.25 + dx, [0, rail.getAttribute('position').count]);
          const palm = underside(f.geometry, h.x + dx, -0.42 + dz, f.joints.arms[i]!);
          expect(palm - railTop).toBeGreaterThan(-1e-6);
        }
    }
  }
});

it('provides a real steering wheel for both tractor-driver LODs', async () => {
  const { tractorDriverFigure, tractorWagonLump, TRACTOR_SEAT } = await import('./props/farmKit');
  for (const far of [false, true]) {
    const driver = tractorDriverFigure(far);
    const mesh = tractorWagonLump(!far).build();
    const tractor = mesh.getAttribute('position') as BufferAttribute;
    const index = mesh.index!;
    for (const h of driver.joints.hands) {
      const hand = new Vector3(-h.x, h.y + TRACTOR_SEAT.footY, -h.z + TRACTOR_SEAT.x);
      let nearest = Infinity;
      for (let i = 0; i < index.count; i += 3) {
        const tri = new Triangle(
          vertex(tractor, index.getX(i)),
          vertex(tractor, index.getX(i + 1)),
          vertex(tractor, index.getX(i + 2)),
        );
        nearest = Math.min(nearest, hand.distanceTo(tri.closestPointToPoint(hand, new Vector3())));
      }
      expect(nearest, far ? 'far wheel' : 'near wheel').toBeLessThan(0.035);
    }
  }
});

it('supports the entire tilted tractor pelvis above the cushion', async () => {
  const { tractorDriverFigure, TRACTOR_SEAT } = await import('./props/farmKit');
  for (const far of [false, true]) {
    const f = tractorDriverFigure(far);
    const p = f.geometry.getAttribute('position');
    const [start, end] = f.joints.surfaces.torso;
    let bottom = Infinity;
    for (let i = start; i < end; i++)
      if (Math.abs(p.getX(i)) <= 0.22 && Math.abs(p.getZ(i)) <= 0.22)
        bottom = Math.min(bottom, p.getY(i));
    expect(Math.abs(bottom + TRACTOR_SEAT.footY - 1.56)).toBeLessThan(1e-6);
  }
});
