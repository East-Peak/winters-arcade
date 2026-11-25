import { Mesh, MeshLambertMaterial } from 'three';
import { MeshBuilder, type Vec3 } from './meshBuilder';
import { hash2, valueNoise } from './noise';
import { PALETTE } from './palette';
import type { TerrainField } from './terrainField';

const CELL = 12;

/** Dry-grass color for one face: paler on sunlit crowns, deeper in the folds. */
function grassColor(x: number, z: number, slopeY: number): number {
  const patch = valueNoise(x / 90, z / 90, 5);
  if (slopeY < 0.86) return PALETTE.grassShadow;
  if (patch > 0.66) return PALETTE.grassPale;
  if (patch < 0.3) return PALETTE.grassDeep;
  return PALETTE.grassGold;
}

export function buildTerrainMesh(field: TerrainField): Mesh {
  const { minX, maxX, minZ, maxZ } = field.bounds;
  const cols = Math.ceil((maxX - minX) / CELL);
  const rows = Math.ceil((maxZ - minZ) / CELL);
  const heights = new Float32Array((cols + 1) * (rows + 1));
  for (let j = 0; j <= rows; j++) {
    for (let i = 0; i <= cols; i++) {
      heights[j * (cols + 1) + i] = field.heightAt(minX + i * CELL, minZ + j * CELL);
    }
  }
  const at = (i: number, j: number): Vec3 => [
    minX + i * CELL,
    heights[j * (cols + 1) + i] ?? 0,
    minZ + j * CELL,
  ];

  const builder = new MeshBuilder();
  const face = (a: Vec3, b: Vec3, c: Vec3, i: number, j: number, half: number): void => {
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
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const p00 = at(i, j);
      const p10 = at(i + 1, j);
      const p01 = at(i, j + 1);
      const p11 = at(i + 1, j + 1);
      // Alternate the diagonal so the facets don't comb in one direction.
      if ((i + j) % 2 === 0) {
        face(p00, p01, p11, i, j, 0);
        face(p00, p11, p10, i, j, 1);
      } else {
        face(p00, p01, p10, i, j, 0);
        face(p10, p01, p11, i, j, 1);
      }
    }
  }
  const mesh = new Mesh(
    builder.build(),
    new MeshLambertMaterial({ vertexColors: true, flatShading: true }),
  );
  mesh.name = 'terrain';
  return mesh;
}
