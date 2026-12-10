import { expect, it } from 'vitest';
import { Box3, Vector3 } from 'three';
import { createCone, planCones, buildTutorialCones, createTutorialSight } from './tutorialCones';
import { MODEL_ENTRIES } from './modelSheetPlan';
import { buildSheetModel, measureModel } from './modelSheetModels';
import { trainingTrack } from '../tutorial/race';
import { centerLine } from '../tutorial/centerLine';
import game from '../../courses-src/early-birds/out/game.json';
import road from '../../courses-src/early-birds/out/road.json';
import { buildCompiledCourse, type CompiledGame } from '../track/courses/compiled';
import type { RoadFile } from '../courseDraft/types';
import { planWorld } from './worldPlan';
import { createTerrainField } from './terrainField';
const source = buildCompiledCourse('early-birds', game as CompiledGame, road as RoadFile).build(1);
const track = trainingTrack(source);
it('builds a grounded low-poly orange/white cone through the model sheet', () => {
  const entry = MODEL_ENTRIES.find((e) => e.id === 'traffic-cone');
  expect(entry).toBeDefined();
  expect(MODEL_ENTRIES.filter((e) => e.kind === 'cone')).toHaveLength(1);
  const model = buildSheetModel(entry!);
  expect(measureModel(model).triangles).toBeLessThan(100);
  const box = new Box3().setFromObject(createCone());
  expect(box.min.y).toBeCloseTo(0);
  expect(box.getSize(new Vector3()).y).toBeCloseTo(0.7);
});
it('places a whole deterministic center row, occupancy checked against actual scenery', () => {
  const world = planWorld(track, createTerrainField(track), 8);
  const cones = planCones(track, world.roadside.footprints);
  expect(cones).toHaveLength(21);
  expect(cones).toEqual(planCones(track, world.roadside.footprints));
  expect(cones.map((c) => c.s)).toEqual(
    Array.from({ length: 21 }, (_, i) => centerLine(track)!.from + i * 2),
  );
  expect(() => planCones(track, [{ ...cones[0]!, r: 1 }])).toThrow(/occupied/);
  expect(planCones(source, [])).toEqual([]);
  expect(buildTutorialCones(source, []).children).toHaveLength(0);
  expect(buildTutorialCones(track, world.roadside.footprints).children.length).toBeLessThanOrEqual(
    3,
  );
});
it('shows the moto sight only beside the marked practice stretch', () => {
  const sight = createTutorialSight(track);
  const from = centerLine(track)!.from;
  sight.update({ s: from + 3, d: -1.8, watching: true });
  expect(sight.mesh.visible).toBe(true);
  expect(
    Array.from(sight.mesh.geometry.getAttribute('position').array).every(Number.isFinite),
  ).toBe(true);
  sight.update({ s: from - 20, d: -1.8, watching: true });
  expect(sight.mesh.visible).toBe(false);
  const normal = createTutorialSight(source);
  normal.update({ s: from + 3, d: -1.8, watching: true });
  expect(normal.mesh.visible).toBe(false);
});
