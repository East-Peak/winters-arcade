import { expect, it } from 'vitest';
import { Mesh, PerspectiveCamera, Vector3 } from 'three';
import { loadWidthTrack } from '../courseDraft/widthFiles';
import { roadWidthAt } from '../track/roadWidth';
import { toWorld } from '../track/query';
import { buildRoad } from './roadMesh';
import { dressingBox } from './dressingPlan';
import { roadClear, sidewalkOuter } from './urbanPlan';
import { archPosts } from './archPosts';
import { cameraPose, LANDSCAPE_RIG, PORTRAIT_RIG, PHONE_LANDSCAPE_RIG } from './camera';
import { planJunction } from './junction';
const track = loadWidthTrack(new URL('../../courses-src/cats-hill-classic/', import.meta.url));
const { widthProfile, ...legacyTrack } = track;

it('draws asphalt and edge paint to the granted corridor', () => {
  const group = buildRoad(track, []);
  for (const station of [0, 50, 550, 650, 850]) {
    const s = Math.round(station / track.step) * track.step;
    const edges = roadWidthAt(track, s);
    for (const d of [edges.left, edges.right, edges.left + 0.2, edges.right - 0.2]) {
      const p = toWorld(track, s, d);
      let nearest = Infinity;
      for (const mesh of group.children as Mesh[]) {
        const a = mesh.geometry.getAttribute('position');
        for (let i = 0; i < a.count; i++)
          nearest = Math.min(nearest, Math.hypot(a.getX(i) - p.x, a.getZ(i) - p.z));
      }
      expect(nearest, `${s}/${d}`).toBeLessThan(0.02);
    }
  }
});
it('moves banners and houses by the edge displacement and occupancy rejects wider tarmac', () => {
  const banner = dressingBox(track, 'dressingBanner', 40, 1, 4.25);
  expect(banner.lateral).toBeCloseTo(5.75);
  expect(roadClear(track, banner)).toBe(true);
  const home = dressingBox(track, 'residentialHouse', 40, -1, 14);
  expect(home.lateral).toBeCloseTo(-15.5);
  const intrusion = { ...banner, ...toWorld(track, 40, 4.5), lateral: 4.5, hx: 0.1, hz: 0.1 };
  expect(roadClear(track, intrusion)).toBe(false);
  expect(sidewalkOuter(track, 40, 1)).toBeGreaterThan(5);
  for (const p of archPosts(track, 40)) {
    const c = toWorld(track, 40, 0);
    expect(Math.hypot(p.x - c.x, p.z - c.z)).toBeGreaterThan(5.5);
  }
});
it('joins side-road flare ends to the widened edge', () => {
  const junction = planJunction(track, 40, 1, 10);
  for (const ends of junction.mouth.flareEnds) {
    const p = ends[1];
    let nearest = Infinity;
    for (let s = 20; s < 60; s += 0.02) {
      const q = toWorld(track, s, roadWidthAt(track, s).left);
      nearest = Math.min(nearest, Math.hypot(q.x - p[0], q.z - p[2]));
    }
    expect(nearest).toBeLessThan(0.03);
  }
});
it('keeps the broad road and approaching funnel in every camera shape', () => {
  for (const [rig, aspect] of [
    [LANDSCAPE_RIG, 16 / 9],
    [PORTRAIT_RIG, 9 / 19.5],
    [PHONE_LANDSCAPE_RIG, 19.5 / 9],
  ] as const) {
    for (const s of [40, 480, 510, 850]) {
      const pose = cameraPose(track, s, 0, rig);
      const camera = new PerspectiveCamera(pose.fov, aspect, 0.1, 1000);
      camera.position.set(pose.position.x, pose.position.y, pose.position.z);
      camera.lookAt(pose.target.x, pose.target.y, pose.target.z);
      camera.updateMatrixWorld();
      for (const ahead of [8, 18])
        for (const d of ['left', 'right'] as const) {
          const p = toWorld(track, s + ahead, roadWidthAt(track, s + ahead)[d]);
          const v = new Vector3(p.x, p.y, p.z).project(camera);
          expect(Math.abs(v.x), `${s} ${ahead} aspect ${aspect}`).toBeLessThan(1);
          expect(Math.abs(v.y)).toBeLessThan(1);
        }
    }
  }
});

it('puts inward edge cues ahead of the main funnel, never on unprofiled roads', async () => {
  const { narrowingCues } = await import('./widthPlacement');
  const cues = narrowingCues(track);
  expect(cues.some((c) => c.s > 470 && c.s < 535)).toBe(true);
  for (const c of cues) {
    const w = roadWidthAt(track, c.s);
    expect(c.d).toBeGreaterThan(w.left);
    expect(c.d).toBeLessThan(w.right);
  }
  expect(narrowingCues(legacyTrack)).toEqual([]);
});

it('keeps riders at asphalt height across the widened road', async () => {
  const { roadDrop } = await import('./widthPlacement');
  expect(roadDrop(track, 40, 4.8)).toBe(0);
  expect(roadDrop(track, 40, 5.5)).toBeCloseTo(0.09);
});

it('allows scenery beside the narrow side of an asymmetric road, rejects its wider side', () => {
  const asymmetric = {
    ...track,
    widthProfile: {
      ...widthProfile!,
      exceptions: [],
      knots: [
        { atM: 0, widthM: 10, offsetM: 2 },
        { atM: widthProfile!.lengthM, widthM: 10, offsetM: 2 },
      ],
    },
  };
  const box = (d: number) => ({
    ...dressingBox(track, 'dressingBanner', 40, Math.sign(d), Math.abs(d)),
    ...toWorld(track, 40, d),
    lateral: d,
    hx: 0.1,
    hz: 0.1,
  });
  expect(roadClear(asymmetric, box(-3.5))).toBe(true);
  expect(roadClear(asymmetric, box(6.5))).toBe(false);
});

it('keeps every criterium roadside footprint off the granted tarmac', async () => {
  const { compiledRegistry } = await import('../track/courses/catalog');
  const { planRoadside } = await import('./roadside');
  const { createTerrainField } = await import('./terrainField');
  const { sceneryFor } = await import('./sceneryRecipes');
  const { obstacleOf } = await import('./keepOut');
  const { PERSON_SCALE } = await import('./personBody');
  for (const id of [
    'cats-hill-classic',
    ...compiledRegistry.ids.filter((id) => id !== 'cats-hill-classic'),
  ]) {
    const compiled = (await compiledRegistry.load(id))!;
    if (compiled.course.kind !== 'criterium') continue;
    const t = compiled.build(1);
    const plan = planRoadside(t, createTerrainField(t), sceneryFor(t.course), 5, obstacleOf);
    const failures: string[] = [];
    for (const p of plan.placements) {
      if (!/Banner|Barrier|House|Fence|spectator|cone/i.test(p.prop)) continue;
      const bounds = obstacleOf(p);
      const box =
        p.prop === 'crowdBarrier'
          ? {
              ...p,
              x: p.x + Math.sin(p.yaw) * 2.5 * PERSON_SCALE,
              z: p.z + Math.cos(p.yaw) * 2.5 * PERSON_SCALE,
              hx: 0.35 * PERSON_SCALE,
              hz: 2.57 * PERSON_SCALE,
            }
          : p.prop.startsWith('spectator:')
            ? { ...p, hx: 0.3, hz: 0.3 }
            : bounds
              ? { ...p, hx: bounds.hx, hz: bounds.hz }
              : undefined;
      if (box && !roadClear(t, box)) failures.push(`${p.prop}@${p.s.toFixed(1)}`);
    }
    expect(failures, id).toEqual([]);
    expect(plan.placements.length).toBeGreaterThan(0);
  }
}, 60000);

it('moves feed tents, tables and handlers with the granted right edge', async () => {
  const { planFeedZone } = await import('./feedZone');
  const { createTerrainField } = await import('./terrainField');
  const { sceneryFor } = await import('./sceneryRecipes');
  const legacy = legacyTrack;
  const field = createTerrainField(track),
    table = sceneryFor(track.course);
  const old = planFeedZone(legacy, field, table, 40),
    wide = planFeedZone(track, field, table, 40);
  expect(wide.tents[0]!.lateral - old.tents[0]!.lateral).toBeCloseTo(1.5);
  expect(wide.things[0]!.lateral - old.things[0]!.lateral).toBeCloseTo(1.5);
  expect(wide.handlers[0]!.lateral - old.handlers[0]!.lateral).toBeCloseTo(1.5);
});

it('keeps road-following tree rows at their original curb setback', async () => {
  const { loadTrack } = await import('../track');
  const { planOrchard } = await import('./treePlan');
  const { createTerrainField } = await import('./terrainField');
  const { sceneryFor } = await import('./sceneryRecipes');
  const t = loadTrack('winters');
  const wide = {
    ...t,
    widthProfile: {
      lengthM: t.length,
      knots: [
        { atM: 0, widthM: 10 },
        { atM: t.length, widthM: 10 },
      ],
      mapping: [{ gameStart: 0, gameEnd: t.length, realStartM: 0, realEndM: t.length }],
    },
  };
  const field = createTerrainField(t),
    table = sceneryFor(t.course);
  const old = planOrchard(t, field, table, null),
    next = planOrchard(wide, field, table, null);
  expect(old.length).toBeGreaterThan(0);
  const first = next.find(
    (p) => p.s === old[0]!.s && Math.sign(p.lateral) === Math.sign(old[0]!.lateral),
  )!;
  expect(Math.abs(first.lateral) - Math.abs(old[0]!.lateral)).toBeCloseTo(1.5);
});

it('faces narrowing cues upward on both sides', () => {
  const meshes = buildRoad(track, []).children.filter((p) =>
    p.name.startsWith('narrowing-'),
  ) as Mesh[];
  expect(meshes.length).toBeGreaterThan(0);
  for (const mesh of meshes) {
    const normals = mesh.geometry.getAttribute('normal');
    for (let i = 0; i < normals.count; i++)
      expect(
        normals.getY(i),
        `${mesh.name} vertex ${i} of ${normals.count}`,
      ).toBeGreaterThanOrEqual(0);
  }
});
it('moves driveway occupancy with its rendered apron', async () => {
  const { laneOf } = await import('./keepOut');
  const lane = laneOf(track, { s: 40, side: 1, from: 3.5, to: 12, width: 3 });
  const center = toWorld(track, 40, (3.5 + 12) / 2 + 1.5);
  expect(lane.x).toBeCloseTo(center.x);
  expect(lane.z).toBeCloseTo(center.z);
});

it('keeps a side-road shoulder slope on the same shifted outer edge as the road mesh', async () => {
  const { shoulderFraction } = await import('./widthPlacement');
  // Original shoulder: 3.5 to 8.5; widened: 5 to 10, same five-meter run.
  expect(shoulderFraction(track, 40, 5, 8.5)).toBe(0);
  expect(shoulderFraction(track, 40, 7.5, 8.5)).toBeCloseTo(0.5);
  expect(shoulderFraction(track, 40, 10, 8.5)).toBe(1);
});

it('splits the mesh exactly at width knots and automatic exception taper boundaries', async () => {
  const { roadStations } = await import('./widthPlacement');
  const stations = roadStations(track);
  for (const k of widthProfile!.knots) {
    const sector = widthProfile!.mapping.find((m) => k.atM <= m.realEndM)!;
    const s =
      sector.gameStart +
      ((k.atM - sector.realStartM) / (sector.realEndM - sector.realStartM)) *
        (sector.gameEnd - sector.gameStart);
    expect(stations.some((v) => Math.abs(v - s) < 1e-8)).toBe(true);
  }
  const { compiledRegistry } = await import('../track/courses/catalog');
  const t = (await compiledRegistry.load('golden-state-criterium'))!.build(1);
  const cuts = roadStations(t);
  for (const e of t.widthProfile!.exceptions!)
    for (const s of [e.from - e.taper, e.from, e.to, e.to + e.taper]) {
      const lap = ((s % t.length) + t.length) % t.length;
      expect(cuts.some((v) => Math.abs(v - lap) < 1e-8)).toBe(true);
    }
});

it('moves curbside survey and flyby cameras with the right edge', async () => {
  const { testCameraPose } = await import('./testCameras');
  const { flybyPose, bunchOf, planShot } = await import('./flyby');
  const bunch = bunchOf([{ s: 40, d: 0 }], 10),
    plan = planShot('roadside', bunch, 6);
  for (const poses of [
    [testCameraPose(legacyTrack, 'side', 40, 0), testCameraPose(track, 'side', 40, 0)],
    [
      flybyPose(legacyTrack, 'roadside', 0, bunch, plan),
      flybyPose(track, 'roadside', 0, bunch, plan),
    ],
  ]) {
    const [a, b] = poses;
    expect(Math.hypot(b!.position.x - a!.position.x, b!.position.z - a!.position.z)).toBeCloseTo(
      1.5,
    );
  }
});
