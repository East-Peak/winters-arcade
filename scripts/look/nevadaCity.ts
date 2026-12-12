import { readFileSync } from 'node:fs';
import { loadWidthTrack } from '../../src/courseDraft/widthFiles';
import { registerCourseLook, registerUrbanCorners } from '../../src/render/defaultLook';
import { planRoadside } from '../../src/render/roadside';
import { sceneryFor } from '../../src/render/sceneryRecipes';
import { createTerrainField } from '../../src/render/terrainField';
import { nevadaCityShot } from '../../src/render/nevadaCityShots';

/** Build once per capture with the same course, width, terrain and occupancy as the renderer. */
export function nevadaCityQueries() {
  const directory = new URL('../../courses-src/nevada-city/', import.meta.url);
  const read = (file: string) =>
    JSON.parse(readFileSync(new URL(`out/${file}.json`, directory), 'utf8'));
  const track = loadWidthTrack(directory);
  registerCourseLook(track.course.id, { ...read('look'), frontage: read('frontage') });
  registerUrbanCorners(track.course.id, read('game').corners);
  const plan = planRoadside(track, createTerrainField(track), sceneryFor(track.course), 1.5);
  return (query: string) => nevadaCityShot(query, track, plan.placements);
}
