import { Group, Mesh, MeshLambertMaterial } from 'three';
import { MeshBuilder, type Vec3 } from './meshBuilder';
import { FOG_FAR } from './cull';
import { hash2, valueNoise } from './noise';
import { PALETTE } from './palette';
import type { TerrainField } from './terrainField';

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

/** Dry-grass color for one face: paler on sunlit crowns, deeper in the folds. */
function grassColor(x: number, z: number, slopeY: number): number {
  const patch = valueNoise(x / 90, z / 90, 5);
  if (slopeY < 0.86) return PALETTE.grassShadow;
  if (patch > 0.66) return PALETTE.grassPale;
  if (patch < 0.3) return PALETTE.grassDeep;
  return PALETTE.grassGold;
}

/** Cells a side of one tile: a tile is its own mesh, so the renderer can skip those out of view. */
export const TERRAIN_TILE = 20;

/** The ground, one mesh per tile of cells (`name` is the tile's column and row). */
export function buildTerrainMesh(field: TerrainField): Group {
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

  const tiles = new Map<number, MeshBuilder>();
  const face = (
    builder: MeshBuilder,
    a: Vec3,
    b: Vec3,
    c: Vec3,
    i: number,
    j: number,
    half: number,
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
    const shade = 0.94 + 0.12 * hash2(i, j, half);
    builder.tri(a, b, c, grassColor(a[0], a[2], slopeY), shade);
  };
  for (const [i, j] of visibleCells(field)) {
    const tile = Math.floor(j / TERRAIN_TILE) * cols + Math.floor(i / TERRAIN_TILE);
    let builder = tiles.get(tile);
    if (!builder) {
      builder = new MeshBuilder();
      tiles.set(tile, builder);
    }
    const p00 = at(i, j);
    const p10 = at(i + 1, j);
    const p01 = at(i, j + 1);
    const p11 = at(i + 1, j + 1);
    // Alternate the diagonal so the facets don't comb in one direction.
    if ((i + j) % 2 === 0) {
      face(builder, p00, p01, p11, i, j, 0);
      face(builder, p00, p11, p10, i, j, 1);
    } else {
      face(builder, p00, p01, p10, i, j, 0);
      face(builder, p10, p01, p11, i, j, 1);
    }
  }
  const material = new MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const group = new Group();
  group.name = 'terrain';
  for (const [tile, builder] of tiles) {
    const mesh = new Mesh(builder.build(), material);
    mesh.name = `terrain-${tile}`;
    mesh.userData.far = true;
    group.add(mesh);
  }
  return group;
}
