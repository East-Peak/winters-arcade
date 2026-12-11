import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { loadWidthTrack } from '../courseDraft/widthFiles';
import { pieces } from '../track/course';
import { gameplayAvoid, planRoadside } from './roadside';
import { registerCourseLook, registerUrbanCorners } from './defaultLook';
import { sceneryFor } from './sceneryRecipes';
import { surfaceAt } from './terrainMesh';
import { createTerrainField } from './terrainField';
import { planFinishCrowd, inFinishCrowd } from './finishCrowd';
import { roadClear } from './urbanPlan';

const read = (file: string) =>
  JSON.parse(readFileSync(`courses-src/early-birds/${file}.json`, 'utf8'));
const game = read('out/game');
const track = loadWidthTrack(new URL('../../courses-src/early-birds/', import.meta.url));
const crowd = { beforeM: 60, afterM: 40 };

it('wraps an asymmetric crowd window around the line, including a shifted line', () => {
  for (const finish of [0, 250, track.length]) {
    for (const offset of [-60, -20, 0, 40])
      expect(inFinishCrowd(track.length, finish, finish + offset, crowd)).toBe(true);
    for (const offset of [-61, 41, 150])
      expect(inFinishCrowd(track.length, finish, finish + offset, crowd)).toBe(false);
  }
});
it('plans a bounded crowd on both sides before and after the finish, clear of the road', () => {
  const plan = planFinishCrowd(track, crowd);
  const finish = pieces(track.course, 'finish')[0]!.at;
  expect(plan.length).toBeGreaterThanOrEqual(40);
  expect(plan.length).toBeLessThanOrEqual(52);
  for (const side of [-1, 1]) {
    expect(plan.some((p) => Math.sign(p.lateral) === side && p.s > track.length - 60)).toBe(true);
    expect(plan.some((p) => Math.sign(p.lateral) === side && p.s < 40)).toBe(true);
  }
  for (const p of plan) {
    expect(inFinishCrowd(track.length, finish, p.s, crowd)).toBe(true);
    expect(roadClear(track, p, 0.3)).toBe(true);
    expect(p.lowDetail).toBe(true);
  }
});
it('integrates the finish crowd and one marshal per compiled corner without extra spectator clusters', () => {
  registerCourseLook(track.course.id, {
    ...read('out/look'),
    crowd,
    frontage: read('out/frontage'),
  });
  registerUrbanCorners(track.course.id, game.corners);
  const field = createTerrainField(track);
  const plan = planRoadside(track, field, sceneryFor(track.course), 1.5);
  expect(plan.placements.some((p) => p.prop === 'officeParking')).toBe(true);
  expect(plan.placements.some((p) => p.prop === 'officeBlock')).toBe(true);
  expect(plan.placements.some((p) => p.prop === 'lampPost')).toBe(true);
  expect(plan.placements.some((p) => p.prop === 'yardTree')).toBe(true);
  expect(
    plan.placements.some((p) => ['brickStorefront', 'roundedCornerBlock'].includes(p.prop)),
  ).toBe(false);
  const spectators = plan.placements.filter((p) => p.prop.startsWith('spectator:'));
  expect(spectators.length).toBeGreaterThanOrEqual(40);
  for (const p of spectators) expect(p.y).toBeCloseTo(surfaceAt(field, p.x, p.z) - 0.05, 6);
  expect(
    plan.placements
      .filter((p) => p.prop === 'official:marshal')
      .map((p) => p.s)
      .sort((a, b) => a - b),
  ).toEqual(
    game.corners.map((c: { gameM: number }) => c.gameM).sort((a: number, b: number) => a - b),
  );
  expect(plan.placements.filter((p) => p.prop === 'official:judge')).toHaveLength(1);
  for (const p of spectators)
    expect(inFinishCrowd(track.length, pieces(track.course, 'finish')[0]!.at, p.s, crowd)).toBe(
      true,
    );
});

it('keeps the crowd outside finish fixture clearances across the lap seam', () => {
  const finish = pieces(track.course, 'finish')[0]!.at;
  const plan = planFinishCrowd(track, crowd, gameplayAvoid(track, 1.5));
  const near = plan.filter((p) =>
    inFinishCrowd(track.length, finish, p.s, { beforeM: 16, afterM: 16 }),
  );
  expect(near.length).toBeGreaterThan(0);
  for (const p of near) expect(Math.abs(p.lateral)).toBeGreaterThan(12);
});

it.each([
  { beforeM: 1, afterM: 40 },
  { beforeM: 60, afterM: 1 },
])('populates both approaches even for a short requested extent: %j', (extent) => {
  const finish = pieces(track.course, 'finish')[0]!.at;
  const plan = planFinishCrowd(track, extent);
  for (const side of [-1, 1]) {
    expect(
      plan.some(
        (p) =>
          Math.sign(p.lateral) === side &&
          inFinishCrowd(track.length, finish, p.s, { beforeM: extent.beforeM, afterM: 0 }),
      ),
    ).toBe(true);
    expect(
      plan.some(
        (p) =>
          Math.sign(p.lateral) === side &&
          inFinishCrowd(track.length, finish, p.s, { beforeM: 0, afterM: extent.afterM }),
      ),
    ).toBe(true);
  }
  expect(plan.length).toBeLessThanOrEqual(52);
});
