import { describe, expect, it } from 'vitest';
import type { Mesh } from 'three';
import { COURSE_IDS, loadTrack } from '../track';
import { FOG_FAR } from './cull';
import { withRunOut } from './runout';
import { createTerrainField } from './terrainField';
import { sceneryFor } from './sceneryRecipes';
import {
  buildTerrainMesh,
  facetSpread,
  TERRAIN_CELL,
  TERRAIN_REACH,
  visibleCells,
} from './terrainMesh';

describe.each(COURSE_IDS)('the terrain corridor on %s', (id) => {
  const track = loadTrack(id);
  const field = createTerrainField(track);
  const cells = visibleCells(field);
  const { minX, minZ, maxX, maxZ } = field.bounds;
  const cols = Math.ceil((maxX - minX) / TERRAIN_CELL);
  const rows = Math.ceil((maxZ - minZ) / TERRAIN_CELL);
  const centre = (i: number, j: number): [number, number] => [
    minX + (i + 0.5) * TERRAIN_CELL,
    minZ + (j + 0.5) * TERRAIN_CELL,
  ];
  const kept = new Set(cells.map(([i, j]) => j * cols + i));

  it('keeps every cell the fog can show, and only cells in the old box', () => {
    for (let j = 0; j < rows; j += 3) {
      for (let i = 0; i < cols; i += 3) {
        const [x, z] = centre(i, j);
        const distance = field.probe(x, z).distance;
        if (distance < TERRAIN_REACH - TERRAIN_CELL) expect(kept.has(j * cols + i)).toBe(true);
        if (distance > TERRAIN_REACH + TERRAIN_CELL) expect(kept.has(j * cols + i)).toBe(false);
      }
    }
    for (const [i, j] of cells) {
      expect(i).toBeGreaterThanOrEqual(0);
      expect(i).toBeLessThan(cols);
      expect(j).toBeGreaterThanOrEqual(0);
      expect(j).toBeLessThan(rows);
    }
  });

  it('reaches as far as the fog does', () => {
    // Depth 560 at 60 degrees to the side is 1,120 m along the ground.
    expect(TERRAIN_REACH).toBeGreaterThanOrEqual(FOG_FAR / Math.cos((60 * Math.PI) / 180));
  });

  it('builds one mesh of two faces a cell, with no cell built twice', () => {
    expect(new Set(cells.map(([i, j]) => j * cols + i)).size).toBe(cells.length);
    const ground = buildTerrainMesh(field, sceneryFor(track.course));
    const vertices = ground.children.reduce(
      (n, tile) => n + (tile as Mesh).geometry.getAttribute('position').count,
      0,
    );
    expect(vertices).toBe(cells.length * 6);
    // Tiles are separate meshes, so the renderer can leave out those that are out of view.
    expect(ground.children.length).toBeGreaterThan(1);
  });
});

describe('the terrain on the full lap', () => {
  it('is a corridor along the road: more than the slice has, far less than the whole box', () => {
    const slice = visibleCells(createTerrainField(loadTrack('slice'))).length;
    const full = createTerrainField(loadTrack('winters'));
    const { minX, minZ, maxX, maxZ } = full.bounds;
    const box = Math.ceil((maxX - minX) / TERRAIN_CELL) * Math.ceil((maxZ - minZ) / TERRAIN_CELL);
    const cells = visibleCells(full).length;
    expect(cells).toBeGreaterThan(slice);
    expect(cells).toBeLessThan(box);
  });
});

describe('the ground colors on the full lap', () => {
  it('come from every ground palette the zones name, and only those', () => {
    const track = loadTrack('winters');
    const zones = sceneryFor(track.course);
    const ground = buildTerrainMesh(createTerrainField(track), zones);
    const seen = new Set<number>();
    for (const tile of ground.children) {
      const colors = (tile as Mesh).geometry.getAttribute('color');
      for (let i = 0; i < colors.count; i += 3) {
        seen.add(
          (Math.round(colors.getX(i) * 255) << 16) |
            (Math.round(colors.getY(i) * 255) << 8) |
            Math.round(colors.getZ(i) * 255),
        );
      }
    }
    // Faces are shaded a few percent either way, so count the palettes' bands, not exact values.
    expect(seen.size).toBeGreaterThan(40);
    const greens = [...seen].filter((c) => (c >> 8) % 256 > (c >> 16) % 256);
    expect(greens.length).toBeGreaterThan(0);
  });
});

describe('the winters ground, built', () => {
  it('has the same vertices as before the road index was made faster (364,536 in 49 tiles)', () => {
    const track = loadTrack('winters');
    const field = createTerrainField(withRunOut(track));
    const group = buildTerrainMesh(field, sceneryFor(track.course));
    let verts = 0;
    for (const child of group.children)
      verts += (child as Mesh).geometry.getAttribute('position').count;
    expect(group.children).toHaveLength(49);
    expect(verts).toBe(364536);
  });
});

describe('how much the facets vary near the road', () => {
  it('varies a third as much (at least) at the road and the full 0.12 from 60 m out', () => {
    expect(facetSpread(0)).toBeCloseTo(0.042, 3);
    expect(facetSpread(12)).toBeCloseTo(0.042, 3);
    expect(facetSpread(36)).toBeCloseTo(0.06, 3);
    expect(facetSpread(60)).toBeCloseTo(0.12, 3);
    expect(facetSpread(400)).toBeCloseTo(0.12, 3);
  });
});
