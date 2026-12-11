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
    season: 'gold',
    crowd: { beforeM: 60, afterM: 40 },
    sky: 1,
  });
  const recipe = sceneryFor(track.course).zones[0]!.recipe;
  expect(recipe.ground).toBe('dryGold');
  expect(recipe.trees.mix).toEqual({ grayPine: 3, valleyOak: 2 });
});
it('gives downtown balcony shops and the hill blocks pale porch cottages', () => {
  expect(of('hillTownStore').length).toBeGreaterThan(4);
  expect(of('hillTownCottage').length).toBeGreaterThan(12);
  for (const p of [...of('hillTownStore'), ...of('hillTownCottage')])
    expect(p.lotPad).toBeDefined();
  expect(of('dressingPicket').length).toBeGreaterThan(12);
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
    if (distance(c.gameM, finish) > track.length * 0.14) {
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
      .map((p) => p.s)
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
