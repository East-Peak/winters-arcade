import { dressingFor } from './courseDressing';
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { makePlane, makeRoute } from '../courseSheet/geo';
import { buildCharacter, parseLocalBuilt } from '../courseSheet/character';
import { compileFrontage, frontageAt } from './frontageLook';
import { buildCompiledCourse } from '../track/courses/compiled';
import { planFrontage } from './frontagePlan';
import { boxesOverlap, roadClear } from './urbanPlan';
import { PROP_LIBRARY } from './props/index';
import { PropBuilder } from './props/propKit';

const read = (id: string, file: string) =>
  JSON.parse(readFileSync(`courses-src/${id}/out/${file}.json`, 'utf8'));
export const ids = [
  'cats-hill-classic',
  'watsonville',
  'berkeley-streets-criterium',
  'santa-cruz-classic-criterium',
];
it('keeps side boundaries and unknown evidence distinct from the fallback', () => {
  const character = read(ids[0]!, 'sheet').character;
  const data = compileFrontage(
    character,
    [],
    makeRoute([
      { lat: 0, lon: 0 },
      { lat: 0.01, lon: 0 },
    ]),
  );
  expect(frontageAt(data, 700, -1)).toBe('residential');
  expect(frontageAt(data, 674.999, 1)).toBe('residential');
  expect(frontageAt(data, 675, 1)).toBe('school/park/green');
  expect(frontageAt({ ...data, runs: [] }, 700, 1)).toBe('unknown');
});
it('includes every nearby footprint, even one not selected as the nearest sampled building', () => {
  const plane = makePlane(0, 0),
    route = makeRoute([
      { lat: 0, lon: 0 },
      { lat: 0.001, lon: 0 },
    ]);
  const ring = (x: number, y: number) =>
    [
      [x, y],
      [x + 8, y],
      [x + 8, y + 6],
      [x, y + 6],
      [x, y],
    ] as [number, number][];
  const features = [ring(10, 20), ring(23, 20), ring(50, 20)].map((rings, i) => ({
    id: `b${i}`,
    tags: { building: 'house' },
    rings: [rings],
    lines: [rings],
    areaM2: 48,
    bounds: [0, 0, 60, 40] as [number, number, number, number],
  }));
  const character = buildCharacter(route, { features, warnings: [] }, plane);
  const data = compileFrontage(character, features, route);
  expect(data.buildings.map((b) => b.id)).toEqual(['b0', 'b1']);
  expect(data.buildings[0]).toMatchObject({ width: 8, depth: 6, height: 3 });
  expect(compileFrontage(character, features, route)).toEqual(data);
  expect(() => parseLocalBuilt('<!DOCTYPE x><osm/>', plane)).toThrow();
});
it.each(ids)(
  'draws measured frontage deterministically without road or prop overlaps: %s',
  (id) => {
    const game = read(id, 'game'),
      track = buildCompiledCourse(id, game, read(id, 'road')).build(1);
    const data = read(id, 'frontage');
    const plan = planFrontage(track, data, 'city-streets', game.corners);
    expect(plan).toEqual(planFrontage(track, data, 'city-streets', game.corners));
    expect(
      plan.placements.some((p) =>
        id === 'cats-hill-classic'
          ? dressingFor(id)!.stretches.some((s) => s.houses.some((h) => h === p.prop))
          : p.prop === 'residentialHouse',
      ),
    ).toBe(true);
    expect(plan.placements.some((p) => p.prop === 'parkLawn')).toBe(true);
    for (const [i, p] of plan.occupied.entries()) {
      if (p.prop !== 'archPost') expect(roadClear(track, p), `${id} ${p.prop}`).toBe(true);
      for (const q of plan.occupied.slice(i + 1))
        expect(boxesOverlap(p, q), `${p.prop}/${q.prop}`).toBe(false);
    }
    const counts: Record<string, number> = {};
    let triangles = 0;
    for (const p of plan.placements) {
      counts[p.prop] = (counts[p.prop] ?? 0) + 1;
      const spec = PROP_LIBRARY.find((s) => s.id === p.prop);
      if (spec) {
        const b = new PropBuilder();
        spec.build(b);
        triangles += b.triangleCount;
      }
    }
    console.log(id, counts, { triangles });
    expect(triangles).toBeLessThan(85000);
  },
);
it('loads the four-course evidence through the application boundary', async () => {
  const { registerInspectionLook } = await import('../app/inspectionLook');
  const { registeredLook } = await import('./defaultLook');
  for (const id of ids) {
    const game = read(id, 'game');
    await registerInspectionLook(buildCompiledCourse(id, game, read(id, 'road')));
    expect(registeredLook(id)?.frontage).toEqual(read(id, 'frontage'));
  }
});
it.each(ids)(
  'clears criterium curb cars and retains planted front yards in each neighborhood: %s',
  (id) => {
    const game = read(id, 'game'),
      track = buildCompiledCourse(id, game, read(id, 'road')).build(1);
    const plan = planFrontage(track, read(id, 'frontage'), 'city-streets', game.corners);
    expect(plan.placements.filter((p) => p.prop === 'curbCar')).toHaveLength(0);
    if (id === 'cats-hill-classic')
      expect(plan.placements.filter((p) => p.prop === 'dressingPicket').length).toBeGreaterThan(75);
  },
);
it('includes crossing walls whose vertices all lie outside the 40 m corridor', () => {
  const plane = makePlane(0, 0),
    route = makeRoute([plane.ll(0, -100), plane.ll(0, 100)]);
  const ring = [
    [-100, -5],
    [100, -5],
    [100, 5],
    [-100, 5],
    [-100, -5],
  ] as [number, number][];
  const features = [
    {
      id: 'crossing',
      tags: { building: 'warehouse' },
      rings: [ring],
      lines: [ring],
      areaM2: 2000,
      bounds: [-100, -5, 100, 5] as [number, number, number, number],
    },
  ];
  expect(
    compileFrontage(buildCharacter(route, { features, warnings: [] }, plane), features, route)
      .buildings,
  ).toHaveLength(1);
});
it('uses actual mapped dimensions for downstream keep-outs', async () => {
  const { obstacleOf } = await import('./keepOut');
  expect(
    obstacleOf({
      prop: 'mappedBuilding',
      x: 0,
      y: 0,
      z: 0,
      yaw: 0,
      s: 0,
      lateral: 20,
      building: { width: 34, depth: 26, height: 8, home: false },
    }),
  ).toMatchObject({ hx: 17.02, hz: 13.02 });
});
it('transfers mapped orientation through a changed game heading', () => {
  const id = ids[0]!,
    game = read(id, 'game'),
    track = buildCompiledCourse(id, game, read(id, 'road')).build(1);
  // A small surveyed box, east-west in original northbound space; relative turn is -H.
  const data = {
    ...read(id, 'frontage'),
    buildings: [
      {
        id: 'orientation',
        atM: 100,
        lateral: -30,
        yaw: 0,
        width: 2,
        depth: 1,
        height: 3,
        class: 'residential',
      },
    ],
  };
  const plan = planFrontage(track, data, 'city-streets', game.corners);
  const p = plan.buildings.find((p) => p.building?.width === 2)!;
  expect(p).toBeDefined();
  const { samples } = track;
  const h = samples.reduce((a, b) => (Math.abs(a.s - p.s) < Math.abs(b.s - p.s) ? a : b)).heading;
  expect(Math.abs(Math.sin(p.yaw + h))).toBeLessThan(0.01);
});
it('carries measured lawn and unknown fallback into terrain and the complete world plan', async () => {
  const { registerInspectionLook } = await import('../app/inspectionLook');
  const { createTerrainField } = await import('./terrainField');
  const { planWorld } = await import('./worldPlan');
  const { toWorld } = await import('../track/query');
  for (const id of ids) {
    const game = read(id, 'game'),
      compiled = buildCompiledCourse(id, game, read(id, 'road'));
    await registerInspectionLook(compiled);
    const track = compiled.build(1),
      field = createTerrainField(track);
    const p = toWorld(track, 100, -20);
    expect(field.groundAt?.(p.x, p.z)).toBe('springGrass');
    const world = planWorld(track, field, 4.5);
    expect(
      world.roadside.placements.filter((p) =>
        id === 'cats-hill-classic'
          ? dressingFor(id)!.stretches.some((s) => s.houses.some((h) => h === p.prop))
          : p.prop === 'residentialHouse',
      ).length,
    ).toBeGreaterThan(id === 'cats-hill-classic' ? 100 : 20);
    console.log('world', id, world.roadside.placements.length, world.treeLists.flat().length);
  }
});
it('reserves existing props before adding frontage', () => {
  const id = ids[0]!,
    game = read(id, 'game'),
    track = buildCompiledCourse(id, game, read(id, 'road')).build(1),
    data = read(id, 'frontage');
  const before = planFrontage(track, data, 'city-streets', game.corners);
  const blocked = before.buildings[0]!;
  const after = planFrontage(track, data, 'city-streets', game.corners, 1, [
    { ...blocked, prop: 'existing' },
  ]);
  expect(after.placements.some((p) => p.x === blocked.x && p.z === blocked.z)).toBe(false);
});
it.each(ids)('connects residential drives toward the curb: %s', (id) => {
  const game = read(id, 'game'),
    track = buildCompiledCourse(id, game, read(id, 'road')).build(1);
  const plan = planFrontage(track, read(id, 'frontage'), 'city-streets', game.corners);
  expect(plan.placements.filter((p) => p.prop === 'residentialDrive').length).toBeGreaterThan(3);
});
it('draws a planted strip between curb parking and the residential sidewalk', async () => {
  const { registerInspectionLook } = await import('../app/inspectionLook');
  const { buildRoad } = await import('./roadMesh');
  const { Mesh } = await import('three');
  const id = ids[0]!,
    game = read(id, 'game'),
    compiled = buildCompiledCourse(id, game, read(id, 'road'));
  await registerInspectionLook(compiled);
  const road = buildRoad(compiled.build(1), []);
  let green = 0;
  for (const child of road.children)
    if (child instanceof Mesh && child.name.startsWith('asphalt-')) {
      const colors = child.geometry.getAttribute('color');
      for (let i = 0; i < colors.count; i++)
        if (colors.getY(i) > colors.getX(i) * 1.1 && colors.getY(i) > colors.getZ(i) * 1.1) green++;
      child.geometry.dispose();
    }
  expect(green).toBeGreaterThan(100);
});
it('does not infer lawn outside the measured 40 m corridor', async () => {
  const { registerInspectionLook } = await import('../app/inspectionLook');
  const { createTerrainField } = await import('./terrainField');
  const id = ids[0]!,
    game = read(id, 'game'),
    compiled = buildCompiledCourse(id, game, read(id, 'road'));
  await registerInspectionLook(compiled);
  const field = createTerrainField(compiled.build(1));
  expect(field.groundAt!(field.bounds.minX, field.bounds.minZ)).toBeUndefined();
});

it('varies undressed procedural homes deterministically inside the assumed 6–9 m setbacks', () => {
  const id = ids[0]!,
    game = read(id, 'game');
  const track = buildCompiledCourse('undressed-reference-fixture', game, read(id, 'road')).build(1);
  const plan = planFrontage(track, read(id, 'frontage'), 'city-streets', game.corners);
  const homes = plan.buildings.filter((p) => p.building?.home);
  expect(homes.length).toBeGreaterThan(50);
  expect(new Set(homes.map((p) => p.variant)).size).toBeGreaterThanOrEqual(12);
  expect(new Set(homes.map((p) => p.building!.height))).toEqual(new Set([3, 6]));
  expect(new Set(homes.map((p) => p.building!.depth)).size).toBeGreaterThan(1);
  for (const p of homes) {
    const setback = Math.abs(p.lateral) - p.building!.depth / 2 - track.roadWidth / 2;
    expect(setback).toBeGreaterThanOrEqual(6);
    expect(setback).toBeLessThanOrEqual(9);
  }
});
it('keeps the entire open-road parked car outside the shoulder', async () => {
  const { sceneryFor } = await import('./sceneryRecipes');
  const { shoulderAt } = await import('./sceneryZones');
  const id = ids[0]!,
    game = { ...read(id, 'game'), kind: 'road' };
  const track = buildCompiledCourse(id, game, read(id, 'road')).build(1);
  const data = read(id, 'frontage');
  const plan = planFrontage(
    track,
    {
      ...data,
      buildings: [],
      runs: data.runs.map((r: object) => ({ ...r, footprintsUnmapped: false })),
    },
    'city-streets',
    game.corners,
  );
  const cars = plan.placements.filter((p) => p.prop === 'curbCar');
  expect(cars.length).toBeGreaterThan(0);
  for (const p of cars)
    expect(Math.abs(p.lateral) - 1.02).toBeGreaterThan(
      shoulderAt(sceneryFor(track.course), p.s).out,
    );
});
it('extracts mapped ponds and pitches as facilities rather than buildings', () => {
  const plane = makePlane(0, 0),
    route = makeRoute([plane.ll(0, 0), plane.ll(0, 100)]);
  const ring = [
    [15, 20],
    [45, 20],
    [45, 50],
    [15, 50],
    [15, 20],
  ] as [number, number][];
  const features = [
    {
      id: 'pond',
      tags: { natural: 'water', water: 'pond' },
      rings: [ring],
      lines: [ring],
      areaM2: 100,
      bounds: [15, 20, 45, 50] as [number, number, number, number],
    },
  ];
  const data = compileFrontage(
    buildCharacter(route, { features, warnings: [] }, plane),
    features,
    route,
  );
  expect(data.buildings[0]?.facility).toBe('parkPond');
});
it('leaves mapped islands dry even when they miss the pond tile sample points', () => {
  const plane = makePlane(0, 0),
    route = makeRoute([plane.ll(0, 0), plane.ll(0, 100)]);
  const outer = [
    [15, 20],
    [55, 20],
    [55, 60],
    [15, 60],
    [15, 20],
  ] as [number, number][];
  const hole = [
    [22, 28],
    [24, 28],
    [24, 30],
    [22, 30],
    [22, 28],
  ] as [number, number][];
  const features = [
    {
      id: 'island',
      tags: { natural: 'water', water: 'pond' },
      rings: [outer, hole],
      lines: [outer, hole],
      areaM2: 1596,
      bounds: [15, 20, 55, 60] as [number, number, number, number],
    },
  ];
  const data = compileFrontage(
    buildCharacter(route, { features, warnings: [] }, plane),
    features,
    route,
  );
  expect(
    data.buildings.some(
      (b) => Math.abs(Math.abs(b.lateral) - 27) < 0.1 && Math.abs(b.atM - 32) < 0.1,
    ),
  ).toBe(false);
});
