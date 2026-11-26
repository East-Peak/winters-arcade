import { Track } from '../track/types';
import { hillNoise, smoothstep } from './noise';

export interface RoadProbe {
  /** Horizontal distance from the point to the road centerline, in metres. */
  distance: number;
  /** Road elevation at the nearest centerline sample. */
  roadY: number;
  /** Game distance of that nearest sample. */
  s: number;
}

export interface TerrainField {
  probe(x: number, z: number): RoadProbe;
  heightAt(x: number, z: number): number;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
}

export interface TerrainOptions {
  /** The ground sits this far under the road so the asphalt always wins the depth test. */
  roadbedDrop: number;
  /** Hills start rising this far from the centerline… */
  hillStart: number;
  /** …and reach full height by here. */
  hillFull: number;
  hillHeight: number;
  hillScale: number;
  margin: number;
  seed: number;
}

export const DEFAULT_TERRAIN: TerrainOptions = {
  roadbedDrop: 0.6,
  hillStart: 10,
  hillFull: 130,
  hillHeight: 46,
  hillScale: 1 / 170,
  margin: 320,
  seed: 24,
};

/**
 * The ground as a pure function of (x, z): it hugs the road near the centerline and
 * swells into rolling hills away from it. Pure so props can ask "how high is the
 * ground here?" and tests can assert the road never ends up buried.
 */
export function createTerrainField(
  track: Track,
  options: TerrainOptions = DEFAULT_TERRAIN,
): TerrainField {
  const { samples } = track;
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const p of samples) {
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minZ = Math.min(minZ, p.z);
    maxZ = Math.max(maxZ, p.z);
  }

  const probe = (x: number, z: number): RoadProbe => {
    let best = Infinity;
    let roadY = 0;
    let s = 0;
    for (const p of samples) {
      const dx = p.x - x;
      const dz = p.z - z;
      const d2 = dx * dx + dz * dz;
      if (d2 < best) {
        best = d2;
        roadY = p.y;
        s = p.s;
      }
    }
    return { distance: Math.sqrt(best), roadY, s };
  };

  const heightAt = (x: number, z: number): number => {
    const { distance, roadY } = probe(x, z);
    const rise = smoothstep(options.hillStart, options.hillFull, distance);
    const hills = hillNoise(x * options.hillScale, z * options.hillScale, options.seed) - 0.3;
    return roadY - options.roadbedDrop + rise * hills * options.hillHeight;
  };

  return {
    probe,
    heightAt,
    bounds: {
      minX: minX - options.margin,
      maxX: maxX + options.margin,
      minZ: minZ - options.margin,
      maxZ: maxZ + options.margin,
    },
  };
}
