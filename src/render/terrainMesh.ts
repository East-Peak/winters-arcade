import {
  BufferAttribute,
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshLambertMaterial,
  Sphere,
  Vector3,
} from 'three';
import type { BakeJob } from './bakery';
import { MeshBuilder, type Vec3 } from './meshBuilder';
import { FOG_FAR } from './cull';
import { groundColorWith } from './groundPalettes';
import { hash2 } from './noise';
import { zoneWeights, type SceneryTable, type ZoneWeight } from './sceneryZones';
import type { TerrainField } from './terrainField';
import { vertexLit } from './vertexLit';

export const TERRAIN_CELL = 12;
const CELL = TERRAIN_CELL;
/**
 * Ground is built where the camera can see it. The fog is solid at FOG_FAR of depth, and the
 * widest view (a very wide window, the lens opened at speed) is about 60 degrees to a side, so
 * ground can show up to FOG_FAR / cos(60 degrees) away on the flat; the camera is a few metres
 * off the road. A cell farther than this from the road is never in view.
 */
export const TERRAIN_REACH = Math.ceil(FOG_FAR / Math.cos((60 * Math.PI) / 180)) + 20;

/** The cells (column, row) of the terrain box that are near enough to the road to be built. */
export function visibleCells(field: TerrainField): [number, number][] {
  const { minX, maxX, minZ, maxZ } = field.bounds;
  const cols = Math.ceil((maxX - minX) / CELL);
  const rows = Math.ceil((maxZ - minZ) / CELL);
  const cells: [number, number][] = [];
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      if (field.within(minX + (i + 0.5) * CELL, minZ + (j + 0.5) * CELL, TERRAIN_REACH)) {
        cells.push([i, j]);
      }
    }
  }
  return cells;
}

/**
 * The height of the ground as drawn at a point: the terrain is built on a grid of `TERRAIN_CELL` metres,
 * two triangles to a cell (the diagonal alternates), so between its vertices the surface is not the
 * field's own height. Anything laid on the ground (a track, a ribbon of water) rides this.
 */
export function surfaceAt(field: TerrainField, x: number, z: number): number {
  const { minX, minZ } = field.bounds;
  const gx = (x - minX) / CELL;
  const gz = (z - minZ) / CELL;
  const [i, j] = [Math.floor(gx), Math.floor(gz)];
  const [u, v] = [gx - i, gz - j];
  const h = (a: number, b: number): number =>
    field.heightAt(minX + (i + a) * CELL, minZ + (j + b) * CELL);
  const [h00, h10, h01, h11] = [h(0, 0), h(1, 0), h(0, 1), h(1, 1)];
  if ((i + j) % 2 === 0) {
    return v >= u
      ? h00 + v * (h01 - h00) + u * (h11 - h01)
      : h00 + u * (h10 - h00) + v * (h11 - h10);
  }
  return u + v <= 1
    ? h00 + u * (h10 - h00) + v * (h01 - h00)
    : h11 + (1 - u) * (h01 - h11) + (1 - v) * (h10 - h11);
}

/** How much the brightness of facets varies, by the distance of the block from the road: a third as much at the road, the full 0.12 from 60 m. */
export function facetSpread(distance: number): number {
  return 0.12 * Math.min(1, Math.max(0.35, (distance - 12) / 48));
}

/** How much of straight up is added to each facet's normal (1 is as much as the facet's own). */
export const FACET_SOFTEN = 2.4;

/** The geometry's normals, one to a facet, each turned toward up by `FACET_SOFTEN`. */
export function softenFacets(geometry: BufferGeometry): BufferGeometry {
  const pos = geometry.getAttribute('position').array as ArrayLike<number>;
  const normals = new Float32Array(pos.length);
  for (let i = 0; i < pos.length; i += 9) {
    const [ux, uy, uz] = [
      pos[i + 3]! - pos[i]!,
      pos[i + 4]! - pos[i + 1]!,
      pos[i + 5]! - pos[i + 2]!,
    ];
    const [vx, vy, vz] = [
      pos[i + 6]! - pos[i]!,
      pos[i + 7]! - pos[i + 1]!,
      pos[i + 8]! - pos[i + 2]!,
    ];
    const [fx, fy, fz] = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    const len = Math.hypot(fx, fy, fz) || 1;
    const sign = fy < 0 ? -1 : 1;
    const [nx, ny, nz] = [(sign * fx) / len, (sign * fy) / len + FACET_SOFTEN, (sign * fz) / len];
    const k = 1 / Math.hypot(nx, ny, nz);
    for (let v = 0; v < 9; v += 3) {
      normals[i + v] = nx * k;
      normals[i + v + 1] = ny * k;
      normals[i + v + 2] = nz * k;
    }
  }
  geometry.setAttribute('normal', new BufferAttribute(normals, 3));
  return geometry;
}

/** The ground's height at a tile's corners may miss its extremes by this much, metres, in a stand-in sphere. */
const RELIEF_PAD = 160;

/** The cells of a deferred tile that make one unit of the bakery's work. */
const CELLS_PER_UNIT = 120;

/** Cells a side of one tile: a tile is its own mesh, so the renderer can skip those out of view. */
export const TERRAIN_TILE = 36;

/** The ground, one mesh per tile of cells (`name` is the tile's column and row). */
export function buildTerrainMesh(
  field: TerrainField,
  zones: SceneryTable,
  /** Tiles farther than `radius` metres from this point are left for the bakery (`userData.jobs`); none when absent. */
  around?: { x: number; z: number; radius: number },
): Group {
  const { minX, maxX, minZ, maxZ } = field.bounds;
  const cols = Math.ceil((maxX - minX) / CELL);
  const rows = Math.ceil((maxZ - minZ) / CELL);
  // A corner's height is worked out once, when the first cell that has it asks.
  const heights = new Float32Array((cols + 1) * (rows + 1)).fill(Number.NaN);
  const heightOf = (i: number, j: number): number => {
    const k = j * (cols + 1) + i;
    let h = heights[k] as number;
    if (Number.isNaN(h)) {
      h = field.heightAt(minX + i * CELL, minZ + j * CELL);
      heights[k] = h;
    }
    return h;
  };
  const at = (i: number, j: number): Vec3 => [minX + i * CELL, heightOf(i, j), minZ + j * CELL];

  const face = (
    builder: MeshBuilder,
    a: Vec3,
    b: Vec3,
    c: Vec3,
    i: number,
    j: number,
    half: number,
    weights: readonly ZoneWeight[],
    spread: number,
  ): void => {
    // Face normal's Y component tells us how steep the face is.
    const ux = b[0] - a[0];
    const uy = b[1] - a[1];
    const uz = b[2] - a[2];
    const vx = c[0] - a[0];
    const vy = c[1] - a[1];
    const vz = c[2] - a[2];
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    const slopeY = Math.abs(ny) / Math.hypot(nx, ny, nz);
    // Facets vary in brightness less near the road, where the eye lands first: they read as ground, not as a mosaic.
    const shade = 1 - spread / 2 + spread * hash2(i, j, half);
    const color = groundColorWith(weights, a[0], a[2], slopeY);
    builder.tri(a, b, c, color, shade);
  };
  // The ground's zone is the one of the road nearest a block of 2 by 2 cells (24 m, well inside
  // the 60 m a zone takes to give way to the next): one probe to four cells.
  const blocks: ({ weights: readonly ZoneWeight[]; spread: number } | undefined)[] = new Array(
    Math.ceil(cols / 2) * Math.ceil(rows / 2),
  );
  const blockOf = (i: number, j: number): { weights: readonly ZoneWeight[]; spread: number } => {
    const k = (j >> 1) * Math.ceil(cols / 2) + (i >> 1);
    let w = blocks[k];
    if (!w) {
      const probe = field.probe(minX + ((i >> 1) * 2 + 1) * CELL, minZ + ((j >> 1) * 2 + 1) * CELL);
      const ground = field.groundAt?.(
        minX + ((i >> 1) * 2 + 1) * CELL,
        minZ + ((j >> 1) * 2 + 1) * CELL,
      );
      const weights = zoneWeights(zones, probe.s).map((w) =>
        ground ? { ...w, zone: { ...w.zone, recipe: { ...w.zone.recipe, ground } } } : w,
      );
      w = { weights, spread: facetSpread(probe.distance) };
      blocks[k] = w;
    }
    return w;
  };
  // The cells of each tile of the terrain box.
  const byTile = new Map<number, [number, number][]>();
  for (const [i, j] of visibleCells(field)) {
    const tile = Math.floor(j / TERRAIN_TILE) * cols + Math.floor(i / TERRAIN_TILE);
    const cells = byTile.get(tile);
    if (cells) cells.push([i, j]);
    else byTile.set(tile, [[i, j]]);
  }
  /** Adds the ground of `cells` to `builder`. */
  const addCells = (builder: MeshBuilder, cells: readonly [number, number][]): void => {
    for (const [i, j] of cells) {
      const { weights, spread } = blockOf(i, j);
      const p00 = at(i, j);
      const p10 = at(i + 1, j);
      const p01 = at(i, j + 1);
      const p11 = at(i + 1, j + 1);
      // Alternate the diagonal so the facets don't comb in one direction.
      if ((i + j) % 2 === 0) {
        face(builder, p00, p01, p11, i, j, 0, weights, spread);
        face(builder, p00, p11, p10, i, j, 1, weights, spread);
      } else {
        face(builder, p00, p01, p10, i, j, 0, weights, spread);
        face(builder, p10, p01, p11, i, j, 1, weights, spread);
      }
    }
  };
  // Each facet keeps its own normal (so the ground stays faceted), eased toward straight up so that
  // the facets turned from the sun are no longer near-black against the lit ones.
  const finish = (builder: MeshBuilder): BufferGeometry => softenFacets(builder.build());
  const buildTile = (cells: readonly [number, number][]): BufferGeometry => {
    const builder = new MeshBuilder();
    addCells(builder, cells);
    return finish(builder);
  };
  const material = vertexLit(new MeshLambertMaterial({ vertexColors: true }));
  const group = new Group();
  group.name = 'terrain';
  const jobs: BakeJob[] = [];
  const half = (TERRAIN_TILE * CELL) / 2;
  for (const [tile, cells] of byTile) {
    const [i0, j0] = cells[0]!;
    const centreX = minX + (Math.floor(i0 / TERRAIN_TILE) * TERRAIN_TILE + TERRAIN_TILE / 2) * CELL;
    const centreZ = minZ + (Math.floor(j0 / TERRAIN_TILE) * TERRAIN_TILE + TERRAIN_TILE / 2) * CELL;
    const eager =
      !around ||
      Math.hypot(centreX - around.x, centreZ - around.z) - half * Math.SQRT2 <= around.radius;
    const mesh = new Mesh(new BufferGeometry(), material);
    mesh.name = `terrain-${tile}`;
    mesh.userData.far = true;
    if (eager) {
      mesh.geometry = buildTile(cells);
    } else {
      // Empty until the bakery builds it, but with a position attribute (the scene reads every mesh's) and a sphere
      // that covers the tile (its heights on a coarse grid, padded), so the scene culls it as it will the real one.
      const empty = new BufferGeometry();
      empty.setAttribute('position', new Float32BufferAttribute([], 3));
      // A five by five grid over the tile: a hill inside it is not missed between its corners.
      const hs: number[] = [];
      for (let dz = -1; dz <= 1; dz += 0.5)
        for (let dx = -1; dx <= 1; dx += 0.5)
          hs.push(field.heightAt(centreX + dx * half, centreZ + dz * half));
      const [lo, hi] = [Math.min(...hs), Math.max(...hs)];
      const centreY = (lo + hi) / 2;
      empty.boundingSphere = new Sphere(
        new Vector3(centreX, centreY, centreZ),
        Math.hypot(half * Math.SQRT2, (hi - lo) / 2 + RELIEF_PAD),
      );
      mesh.geometry = empty;
      // A tile is built in slices of cells, each a small unit of the bakery (a frame is not held up by a whole tile).
      const builder = new MeshBuilder();
      const slices: [number, number][][] = [];
      for (let k = 0; k < cells.length; k += CELLS_PER_UNIT)
        slices.push(cells.slice(k, k + CELLS_PER_UNIT));
      jobs.push({
        centre: new Vector3(centreX, centreY, centreZ),
        units: slices.map((slice) => () => addCells(builder, slice)),
        finish: () => {
          mesh.geometry = finish(builder);
          mesh.geometry.computeBoundingSphere();
        },
      });
    }
    group.add(mesh);
  }
  group.userData.jobs = jobs;
  return group;
}
