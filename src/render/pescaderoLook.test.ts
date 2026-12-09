import { describe, expect, it } from 'vitest';
import { loadTrack, toWorld } from '../track';
import { groundColor } from './groundPalettes';
import { createTerrainField } from './terrainField';
import { sceneryFor } from './sceneryRecipes';
import { roadsideSlots, zoneAt } from './sceneryZones';
import { planLakes, levelAt, lakeFrames, lakeGroundAt, inLakeAt, lakeSpanAt } from './lakes';
import { atmosphereAt } from './pescaderoLook';
import { treeLump, treeDistantLump } from './props/treeKit';

describe('Pescadero landscape', () => {
  const track = loadTrack('pescadero');
  it('opens the Pacific on the surveyed left side, below the coastal road', () => {
    const sea = planLakes(track).find((p) => p.lake.id === 'pacific')!;
    expect(sea).toBeDefined();
    expect(sea.lake.side).toBe('left');
    for (const s of [2200, 2500, 3000]) {
      const p = toWorld(track, s, -100);
      expect(levelAt(sea, s)).toBeLessThan(toWorld(track, s, 0).y - 6);
      expect(inLakeAt(lakeFrames(track), p.x, p.z, 0)).toBe(true);
      expect(lakeGroundAt(lakeFrames(track), p.x, p.z, p.y)).toBeLessThan(levelAt(sea, s));
    }
    expect(planLakes(loadTrack('winters'))).toEqual([]);
  });
  it('curves the coastline out of sight at both ends instead of exposing a rectangular water edge', () => {
    const sea = planLakes(track).find((p) => p.lake.id === 'pacific')!.lake;
    for (const s of [sea.from, sea.to]) {
      const span = lakeSpanAt(sea, s)!;
      expect(span.near).toBeGreaterThan(700);
      expect(span.far - span.near).toBeLessThan(40);
    }
    expect(lakeSpanAt(sea, 2500)!.near).toBeLessThan(40);
  });
  it('keeps every road shoulder above the ocean cut, including nearby inland roads', () => {
    const field = createTerrainField(track);
    for (let s = 0; s < track.length; s += 20) {
      for (const lateral of [-4, 0, 4]) {
        const p = toWorld(track, s, lateral);
        expect(field.heightAt(p.x, p.z), `${s} m, ${lateral} m`).toBeGreaterThan(p.y - 2);
      }
    }
  });
  it('keeps coastal mist and forest shade off the open ridge and other courses', () => {
    const coast = atmosphereAt(track.course, 2500);
    const forest = atmosphereAt(track.course, 4200);
    const ridge = atmosphereAt(track.course, 1700);
    expect(coast.far).toBeLessThan(ridge.far);
    expect(forest.sun).toBeLessThan(ridge.sun * 0.5);
    expect(forest.far).toBeLessThan(coast.far);
    expect(atmosphereAt(loadTrack('winters').course, 2500)).toEqual(ridge);
    expect(atmosphereAt(track.course, 2500 + track.length)).toEqual(coast);
    // No instant lighting/fog change crossing a zone boundary.
    expect(
      Math.abs(atmosphereAt(track.course, 400).far - atmosphereAt(track.course, 401).far),
    ).toBeLessThan(10);
  });
  it('keeps the same shade where two redwood sectors meet', () => {
    expect(atmosphereAt(track.course, 700).sun).toBeCloseTo(atmosphereAt(track.course, 550).sun);
    expect(atmosphereAt(track.course, 3930).far).toBeCloseTo(atmosphereAt(track.course, 4200).far);
  });
  it('shows sandy bluff faces beneath green coastal fields', () => {
    const flat = groundColor('coastalFields', 0, 0, 1);
    const cliff = groundColor('coastalFields', 0, 0, 0.4);
    expect((flat >> 8) & 255).toBeGreaterThan((flat >> 16) & 255);
    expect((cliff >> 16) & 255).toBeGreaterThan((cliff >> 8) & 255);
  });
  it('starts among green farms and a small cluster of rural homes', () => {
    const table = sceneryFor(track.course);
    expect(zoneAt(table, 20).recipe.ground).toBe('coastalFields');
    expect(
      table.zones.flatMap((z) => roadsideSlots(z, 'home')).filter((p) => p.s < 300).length,
    ).toBeGreaterThanOrEqual(4);
  });
  it('draws tall narrow redwoods within a small budget at all three detail levels', () => {
    for (const g of [
      treeLump('redwood', 0, 1, true),
      treeLump('redwood', 0, 1, false),
      treeDistantLump('redwood', 0, 1),
    ]) {
      const mesh = g.build();
      mesh.computeBoundingBox();
      const box = mesh.boundingBox!;
      expect(box.max.y).toBeGreaterThan(25);
      expect(box.max.y).toBeGreaterThan((box.max.x - box.min.x) * 3);
      expect(mesh.getIndex()!.count / 3).toBeLessThanOrEqual(600);
      expect(Math.abs(box.min.y)).toBeLessThan(0.1);
    }
  });
});
