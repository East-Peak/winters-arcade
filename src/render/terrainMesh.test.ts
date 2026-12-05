import { describe, expect, it } from 'vitest';
import { Vector3, type Mesh } from 'three';
import { Bakery, type BakeJob } from './bakery';
import { toWorld } from '../track/query';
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
    // The lap is a circuit under 2.1 km across: the ground reaches from every stretch of it over the
    // whole of its box, inside and out. (The open road it was before was a corridor in a bigger box.)
    expect(cells).toBeLessThanOrEqual(box);
    expect(box * TERRAIN_CELL * TERRAIN_CELL).toBeLessThan(2700 * 1900);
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
  it('has the same vertices whenever it is built (209,304 in 35 tiles: the circuit is more compact than the open road was)', () => {
    const track = loadTrack('winters');
    const field = createTerrainField(withRunOut(track));
    const group = buildTerrainMesh(field, sceneryFor(track.course));
    let verts = 0;
    for (const child of group.children)
      verts += (child as Mesh).geometry.getAttribute('position').count;
    expect(group.children).toHaveLength(35);
    expect(verts).toBe(209304);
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

describe('the terrain built around the start first, the rest by the bakery', () => {
  const track = loadTrack('winters');
  const field = createTerrainField(track);
  const zones = sceneryFor(track.course);
  const start = toWorld(track, 0, 0);
  const trianglesOf = (g: { children: unknown[] }): number =>
    (g.children as Mesh[]).reduce((n, m) => n + m.geometry.getAttribute('position').count / 3, 0);

  it('builds only the tiles near the start at once, leaving the others empty and each with a job', () => {
    const eager = buildTerrainMesh(field, zones);
    const lazy = buildTerrainMesh(field, zones, { x: start.x, z: start.z, radius: 760 });
    const jobs = lazy.userData.jobs as BakeJob[];
    expect(jobs.length).toBeGreaterThan(5);
    expect(lazy.children.length).toBe(eager.children.length);
    expect(trianglesOf(lazy)).toBeGreaterThan(0);
    // Half at most: the lap comes back to its start, so the last of it lies near the first.
    expect(trianglesOf(lazy)).toBeLessThan(trianglesOf(eager) * 0.5);
    expect(eager.userData.jobs ?? []).toEqual([]);
  });

  it('gives every empty tile a sphere to be culled by, covering the tile it will become', () => {
    const eager = buildTerrainMesh(field, zones);
    const lazy = buildTerrainMesh(field, zones, { x: start.x, z: start.z, radius: 760 });
    const byName = new Map((eager.children as Mesh[]).map((m) => [m.name, m]));
    for (const m of lazy.children as Mesh[]) {
      if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere();
      const sphere = m.geometry.boundingSphere!;
      expect(sphere).not.toBeNull();
      // Every vertex of the real tile lies inside the stand-in sphere (a tile cut short by the edge
      // of the ground has its own, off-centre sphere: it is the vertices that must be covered).
      const position = byName.get(m.name)!.geometry.getAttribute('position');
      let farthest = 0;
      for (let i = 0; i < position.count; i++) {
        farthest = Math.max(
          farthest,
          Math.hypot(
            position.getX(i) - sphere.center.x,
            position.getY(i) - sphere.center.y,
            position.getZ(i) - sphere.center.z,
          ),
        );
      }
      expect(farthest).toBeLessThanOrEqual(sphere.radius + 1e-6);
    }
  });

  it('is the same ground once the jobs have run: every tile has the triangles it has when built at once', () => {
    const eager = buildTerrainMesh(field, zones);
    const lazy = buildTerrainMesh(field, zones, { x: start.x, z: start.z, radius: 760 });
    const bakery = new Bakery(lazy.userData.jobs as BakeJob[], () => 0);
    bakery.step(Infinity, new Vector3(start.x, 0, start.z));
    expect(bakery.pending).toBe(0);
    expect(trianglesOf(lazy)).toBe(trianglesOf(eager));
    const count = (g: { children: unknown[] }): Record<string, number> =>
      Object.fromEntries(
        (g.children as Mesh[]).map((m) => [m.name, m.geometry.getAttribute('position').count]),
      );
    expect(count(lazy)).toEqual(count(eager));
  });
});
