import type { Placement } from './roadside';
import type { TerrainField } from './terrainField';
import { TERRAIN_CELL } from './terrainMesh';

/** A solid level pad, like crop pads, reaching below the terrain on its low side.
 * Bound all vertices of every terrain triangle under the rotated footprint, rather
 * than sampling only its center or corners (which can miss an interior ridge).
 */
export function seatLot(
  p: Placement,
  field: TerrainField,
  size?: readonly [number, number],
): Placement {
  const width = size?.[0] ?? p.building?.width ?? 30;
  const depth = size?.[1] ?? p.building?.depth ?? 8;
  const c = Math.abs(Math.cos(p.yaw)),
    s = Math.abs(Math.sin(p.yaw));
  const rx = (width * c + depth * s) / 2;
  const rz = (width * s + depth * c) / 2;
  const { minX, minZ } = field.bounds;
  let low = Infinity,
    high = -Infinity;
  for (
    let i = Math.floor((p.x - rx - minX) / TERRAIN_CELL);
    i <= Math.ceil((p.x + rx - minX) / TERRAIN_CELL);
    i++
  )
    for (
      let j = Math.floor((p.z - rz - minZ) / TERRAIN_CELL);
      j <= Math.ceil((p.z + rz - minZ) / TERRAIN_CELL);
      j++
    ) {
      const y = field.heightAt(minX + i * TERRAIN_CELL, minZ + j * TERRAIN_CELL);
      low = Math.min(low, y);
      high = Math.max(high, y);
    }
  return { ...p, y: high + 0.04, lotPad: { width, depth, drop: high - low + 0.08 } };
}
