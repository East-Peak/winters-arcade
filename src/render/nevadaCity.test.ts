import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { loadWidthTrack } from '../courseDraft/widthFiles';
import { registerCourseLook, registerUrbanCorners, registeredLook } from './defaultLook';
import { planRoadside } from './roadside';
import { sceneryFor } from './sceneryRecipes';
import { createTerrainField } from './terrainField';
import { boxesOverlap, roadClear } from './urbanPlan';
import { planFrontage } from './frontagePlan';
import { pieces } from '../track/course';
import { inFinishCrowd } from './finishCrowd';
import { nevadaCityShot } from './nevadaCityShots';
import { nevadaDowntown } from './nevadaCityLayout';
import { realToGame } from '../courseDraft/mapping';

const read = (file: string) =>
  JSON.parse(readFileSync(`courses-src/nevada-city/out/${file}.json`, 'utf8'));
const track = loadWidthTrack(new URL('../../courses-src/nevada-city/', import.meta.url));
registerCourseLook(track.course.id, { ...read('look'), frontage: read('frontage') });
registerUrbanCorners(track.course.id, read('game').corners);
const field = createTerrainField(track);
const plan = planRoadside(track, field, sceneryFor(track.course), 1.5);
const of = (prop: string) => plan.placements.filter((p) => p.prop === prop);

it('pins the render-only Nevada City summary without rewriting compiler output', () => {
  const look = registeredLook('nevada-city')!;
  expect({ season: look.season, crowd: look.crowd, sky: look.sky.sun }).toEqual({
    season: 'green',
    crowd: { beforeM: 60, afterM: 40 },
    sky: 1,
  });
  const recipe = sceneryFor(track.course).zones[0]!.recipe;
  expect(recipe.ground).toBe('redwoodFloor');
  expect(recipe.trees.mix).toEqual({ sierraConifer: 1 });
  expect(
    [...new Set(plan.placements.map((p) => p.prop))]
      .filter((p) => p.startsWith('hillTown') || p.startsWith('gold'))
      .sort(),
  ).toEqual([
    'goldMine',
    'goldMule',
    'goldOreCart',
    'goldPanning',
    'goldProspector',
    'goldWagon',
    'hillTownBarrier',
    'hillTownCottage',
    'hillTownFirehouse',
    'hillTownLamp',
    'hillTownMesh',
    'hillTownPicket',
    'hillTownPine',
    'hillTownStore',
  ]);
});
it('gives downtown balcony shops and the hill blocks pale porch cottages', () => {
  expect(of('hillTownStore').length).toBeGreaterThan(4);
  expect(of('hillTownCottage').length).toBeGreaterThan(12);
  for (const p of [...of('hillTownStore'), ...of('hillTownCottage')])
    expect(p.lotPad).toBeDefined();
  expect(of('hillTownPicket').length).toBeGreaterThan(12);
  expect(of('dressingUtility').length).toBeGreaterThan(6);
  expect(of('hillTownPine').length).toBeGreaterThan(6);
  expect(of('dressingTree').length).toBeGreaterThan(6);
});
it('dresses both finish sides continuously and puts mesh and thin crowds at corners', () => {
  const finish = pieces(track.course, 'finish')[0]!.at;
  for (const side of [-1, 1]) {
    const barriers = of('hillTownBarrier').filter((p) => Math.sign(p.lateral) === side);
    expect(barriers.length).toBeGreaterThanOrEqual(10);
    for (const p of barriers)
      expect(inFinishCrowd(track.length, finish, p.s, { beforeM: 65, afterM: 45 })).toBe(true);
  }
  expect(of('hillTownBarrier').length).toBeGreaterThan(20);
  expect(of('popupTent:2')).toHaveLength(1);
  expect(of('hillTownMesh').length).toBeGreaterThan(4);
  expect(of('official:marshal').length).toBeGreaterThan(2);
});
it('reserves every town footprint against the road and its neighbors', () => {
  const town = planFrontage(track, read('frontage'), 'city-streets', read('game').corners);
  for (const [i, p] of town.occupied.entries()) {
    if (p.prop !== 'archPost') expect(roadClear(track, p), p.prop).toBe(true);
    for (const q of town.occupied.slice(i + 1))
      expect(boxesOverlap(p, q), `${p.prop}/${q.prop}`).toBe(false);
  }
});
it('adds hard leaf shade to the existing road paint batches only', async () => {
  const { dressRoad } = await import('./dressingRoad');
  const { MeshBuilder } = await import('./meshBuilder');
  const b = new MeshBuilder();
  for (let s = 0; s < track.length; s += 5) dressRoad(b, track, s, Math.min(track.length, s + 5));
  const g = b.build();
  expect(g.getAttribute('position').count).toBeGreaterThan(300);
  const n = g.getAttribute('normal');
  for (let i = 0; i < n.count; i++) expect(n.getY(i)).toBeGreaterThan(0.8);
  g.dispose();
});
it('keeps shop fronts on the sidewalk and trees rooted on drawn terrain', async () => {
  const { edgeAt } = await import('./widthPlacement');
  const { surfaceAt } = await import('./terrainMesh');
  for (const p of of('hillTownStore'))
    expect(Math.abs(p.lateral) - 5 - edgeAt(track, p.s, Math.sign(p.lateral))).toBeLessThanOrEqual(
      4.6,
    );
  for (const p of of('hillTownPine')) expect(p.y).toBeCloseTo(surfaceAt(field, p.x, p.z), 6);
});
it('keeps each residential corner watched and finish panels adjacent', () => {
  const finish = pieces(track.course, 'finish')[0]!.at;
  const distance = (a: number, b: number) => {
    const d = Math.abs(a - b);
    return Math.min(d, track.length - d);
  };
  for (const c of read('game').corners)
    if (!nevadaDowntown(track.course, c.gameM)) {
      expect(
        of('official:marshal').some((p) => distance(p.s, c.gameM) <= 25),
        `marshal at ${c.gameM}`,
      ).toBe(true);
      expect(
        of('spectator:clapping').some((p) => distance(p.s, c.gameM) <= 20),
        `crowd at ${c.gameM}`,
      ).toBe(true);
    }
  for (const side of [-1, 1]) {
    const stations = of('hillTownBarrier')
      .filter((p) => Math.sign(p.lateral) === side)
      // Unwrap around the actual finish, including panels across the lap seam.
      .map((p) => ((p.s - finish + track.length * 1.5) % track.length) - track.length / 2)
      .sort((a, b) => a - b);
    for (let i = 1; i < stations.length; i++)
      expect(stations[i]! - stations[i - 1]!).toBeLessThanOrEqual(5.06);
  }
});
it('seats whole shop and cottage pads above the drawn hillside', async () => {
  const { surfaceAt } = await import('./terrainMesh');
  for (const p of [...of('hillTownStore'), ...of('hillTownCottage')]) {
    const pad = p.lotPad!;
    for (let x = -pad.width / 2; x <= pad.width / 2; x += 2)
      for (let z = -pad.depth / 2; z <= pad.depth / 2; z += 2) {
        const y = surfaceAt(
          field,
          p.x + x * Math.cos(p.yaw) + z * Math.sin(p.yaw),
          p.z - x * Math.sin(p.yaw) + z * Math.cos(p.yaw),
        );
        expect(p.y).toBeGreaterThanOrEqual(y);
        expect(p.y - pad.drop).toBeLessThanOrEqual(y);
      }
  }
});

it('places one firehouse in the upper downtown row and one of each open-lot festival scene', () => {
  const fire = of('hillTownFirehouse');
  expect(fire).toHaveLength(1);
  expect(fire[0]!.lotPad).toBeDefined();
  const shops = of('hillTownStore');
  expect(fire[0]!.y).toBeGreaterThan(shops.reduce((n, p) => n + p.y, 0) / shops.length);
  for (const prop of ['goldPanning', 'goldOreCart', 'goldWagon', 'goldMule', 'goldMine']) {
    expect(of(prop), prop).toHaveLength(1);
    if (prop !== 'goldMine') expect(of(prop)[0]!.lotPad, prop).toBeDefined();
  }
  expect(of('hillTownLamp').length).toBeGreaterThan(4);
  expect(of('hillTownPine').filter((p) => Math.abs(p.lateral) > 24).length).toBeGreaterThan(10);
});
it('mixes period spectators at one in six downtown with fewer on the hill', () => {
  const barriers = of('hillTownBarrier');
  const costumed = barriers.filter((p) => (p.variant ?? 0) > 0);
  expect(costumed.length / barriers.length).toBeGreaterThanOrEqual(0.14);
  expect(costumed.length / barriers.length).toBeLessThanOrEqual(0.2);
  expect(costumed.filter((p) => p.variant === 2)).toHaveLength(2);
  expect(costumed.filter((p) => p.variant === 3)).toHaveLength(2);
  expect(of('goldProspector').length).toBeGreaterThanOrEqual(8);
});
it('chooses flatter residential panning and a climbing mine from the current road', async () => {
  const { sampleAt } = await import('../track/query');
  expect(Math.abs(sampleAt(track, of('goldPanning')[0]!.s).grade)).toBeLessThan(0.06);
  expect(sampleAt(track, of('goldMine')[0]!.s).grade).toBeGreaterThan(0.06);
});
it('keeps the four detail shots beside their planned subjects', () => {
  const shots = JSON.parse(readFileSync('scripts/look/packs/nevada-city.json', 'utf8')).shots;
  for (const [name, prop] of [
    ['firehouse', 'hillTownFirehouse'],
    ['panning', 'goldPanning'],
    ['prospector-group', 'hillTownBarrier'],
    ['mine-portal', 'goldMine'],
  ]) {
    const shot = shots.find((s: { name: string }) => s.name === name);
    expect(shot).toBeDefined();
    const query = new URLSearchParams(nevadaCityShot(shot.query, track, plan.placements));
    const s = Number(query.get('at'));
    const subject = of(prop!)
      .filter((p) => prop !== 'hillTownBarrier' || p.variant === 2)
      .sort((a, b) => Math.abs(a.s - s) - Math.abs(b.s - s))[0]!;
    expect(query.get('cam')).toBe(subject.lateral < 0 ? 'street-left' : 'street-right');
    expect(
      Math.min(
        ...of(prop!)
          .filter((p) => prop !== 'hillTownBarrier' || p.variant === 2)
          .map((p) => Math.abs(s - p.s)),
      ),
    ).toBeLessThan(25);
  }
});
it('sets the mine threshold into the bank without a raised building pedestal', async () => {
  const { surfaceAt } = await import('./terrainMesh');
  const mine = of('goldMine')[0]!;
  expect(mine.lotPad).toBeUndefined();
  const y = surfaceAt(
    field,
    mine.x + Math.sin(mine.yaw) * 0.55,
    mine.z + Math.cos(mine.yaw) * 0.55,
  );
  expect(mine.y).toBeCloseTo(y - 0.03, 6);
});

it('keeps residential curbs thin and cottages fenced close to both road edges', async () => {
  const { sidewalkOuter } = await import('./urbanPlan');
  const { edgeAt } = await import('./widthPlacement');
  for (const fraction of [0.28, 0.55])
    for (const side of [-1, 1]) {
      const s = track.length * fraction;
      expect(sidewalkOuter(track, s, side) - edgeAt(track, s, side)).toBeLessThanOrEqual(0.75);
    }
  for (const side of [-1, 1]) {
    expect(
      of('hillTownPicket').filter((p) => Math.sign(p.lateral) === side).length,
    ).toBeGreaterThan(45);
    expect(
      of('hillTownCottage').filter((p) => Math.sign(p.lateral) === side).length,
    ).toBeGreaterThan(18);
  }
});
it('embeds the firehouse between close downtown neighbors', () => {
  const fire = of('hillTownFirehouse')[0]!;
  for (const direction of [-1, 1])
    expect(
      of('hillTownStore').some(
        (p) =>
          Math.sign(p.lateral) === Math.sign(fire.lateral) &&
          (p.s - fire.s) * direction > 0 &&
          (p.s - fire.s) * direction < 16,
      ),
    ).toBe(true);
});
it('plants dense conifer forest through the existing instanced tree planner', async () => {
  const { planScatter } = await import('./treePlan');
  const trees = planScatter(field, sceneryFor(track.course), track);
  expect(trees.length).toBeGreaterThan(2500);
  expect(new Set(trees.map((t) => t.kind))).toEqual(new Set(['sierraConifer']));
});

it('faces the enlarged panning lettering toward the actual incoming road tangent', async () => {
  const { PropBuilder } = await import('./props/propKit');
  const { PROP_LIBRARY } = await import('./props/index');
  const { toWorld } = await import('../track/query');
  const p = of('goldPanning')[0]!;
  const b = new PropBuilder();
  b.at([0, 0, 0], p.yaw, () => PROP_LIBRARY.find((v) => v.id === p.prop)!.build(b, p.variant));
  const g = b.buildBase(),
    positions = g.getAttribute('position'),
    normals = g.getAttribute('normal');
  const before = toWorld(track, p.s - 1, 0),
    after = toWorld(track, p.s + 1, 0);
  const dx = before.x - after.x,
    dz = before.z - after.z,
    length = Math.hypot(dx, dz);
  // Text sits above the board baseline; its face points at riders still approaching the scene.
  const faces = Array.from({ length: positions.count }, (_, i) => i).filter(
    (i) => positions.getY(i) > 2.8 && positions.getY(i) < 3.4 && Math.abs(normals.getY(i)) < 0.01,
  );
  expect(faces.length).toBeGreaterThan(100);
  const toward = faces.filter((i) => (normals.getX(i) * dx + normals.getZ(i) * dz) / length > 0.9);
  expect(toward.length / faces.length).toBeGreaterThan(0.9);
});

it('keeps downtown on the lower start block and last turns, away from the steep drop', () => {
  const end = (name: string) =>
    Math.max(...track.course.sectors.filter((s) => s.name === name).map((s) => s.realEndM));
  const start = (name: string) =>
    Math.min(...track.course.sectors.filter((s) => s.name === name).map((s) => s.realStartM));
  const townEnd = realToGame(track.course.sectors, end('start-climb') * 0.6);
  const lastTurns = realToGame(track.course.sectors, start('last-turns'));
  const downtown = (s: number) => s < townEnd || s >= lastTurns;
  for (const p of [...of('hillTownStore'), ...of('hillTownFirehouse')])
    expect(downtown(p.s), `${p.prop} at ${p.s}`).toBe(true);
  for (const p of of('hillTownCottage')) expect(downtown(p.s)).toBe(false);
  expect(of('hillTownFirehouse')[0]!.s).toBeLessThan(townEnd);
  const panning = of('goldPanning')[0]!.s;
  expect(panning).toBeGreaterThanOrEqual(realToGame(track.course.sectors, start('early-turns')));
  expect(panning).toBeLessThan(realToGame(track.course.sectors, end('early-turns')));
  const mine = of('goldMine')[0]!.s;
  expect(mine).toBeGreaterThanOrEqual(realToGame(track.course.sectors, start('stair-step')));
  expect(mine).toBeLessThan(realToGame(track.course.sectors, end('stair-step')));
});

it('resolves every pack shot from its named block or current placed subject', () => {
  const shots = JSON.parse(readFileSync('scripts/look/packs/nevada-city.json', 'utf8')).shots;
  for (const shot of shots) {
    expect(new URLSearchParams(shot.query).get('atScene')).toBe(shot.name);
    const q = new URLSearchParams(nevadaCityShot(shot.query, track, plan.placements));
    const s = Number(q.get('at'));
    expect(s).toBeGreaterThanOrEqual(0);
    expect(s).toBeLessThan(track.length);
    expect(q.has('atScene')).toBe(false);
    if (shot.name === 'first-corner') expect(s).toBeCloseTo(read('game').corners[0].gameM);
    if (shot.name === 'finish-approach')
      expect(
        inFinishCrowd(track.length, pieces(track.course, 'finish')[0]!.at, s, {
          beforeM: 20,
          afterM: 0,
        }),
      ).toBe(true);
    if (shot.name === 'panning-approach') expect(of('goldPanning')[0]!.s - s).toBeCloseTo(25);
    if (shot.name === 'summit-prospectors')
      expect(of('goldProspector').some((p) => p.s - s > 0 && p.s - s < 30)).toBe(true);
  }
  expect(() => nevadaCityShot('course=nevada-city&atScene=panning', track, [])).toThrow();
});
