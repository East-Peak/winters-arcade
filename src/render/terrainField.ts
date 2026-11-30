import type { Track, TrackSample } from '../track/types';
import { hillNoise, smoothstep } from './noise';
import { sceneryFor } from './sceneryRecipes';
import {
  makeTable,
  reliefFrom,
  RELIEF_BLEND,
  zoneWeights,
  type SceneryTable,
  type ZoneWeight,
} from './sceneryZones';

export interface RoadProbe {
  /** Horizontal distance from the point to the road centerline, in metres. */
  distance: number;
  /** Road elevation at the nearest centerline sample. */
  roadY: number;
  /** Game distance of that nearest sample. */
  s: number;
}

export interface TerrainField {
  /** The nearest centerline sample to a point. */
  probe(x: number, z: number): RoadProbe;
  /** Is any centerline sample within `radius` metres of the point? (Cheaper than a full probe.) */
  within(x: number, z: number, radius: number): boolean;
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
  zones: SceneryTable = sceneryFor(track.course),
): TerrainField {
  // The zones' relief mixes over its own, wider blend.
  const reliefZones = makeTable(zones.zones, RELIEF_BLEND);
  // Zone weights to the metre, worked out once each: the relief of every ground vertex asks.
  const weightCache = new Map<number, readonly ZoneWeight[]>();
  const weightsAt = (s: number): readonly ZoneWeight[] => {
    const key = Math.round(s);
    let w = weightCache.get(key);
    if (!w) {
      w = zoneWeights(reliefZones, key);
      weightCache.set(key, w);
    }
    return w;
  };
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

  const index = createRoadIndex(samples);
  const probe = (x: number, z: number): RoadProbe => {
    const found = index.nearest(x, z);
    const p = samples[found.at] as TrackSample;
    return { distance: Math.sqrt(found.d2), roadY: p.y, s: p.s };
  };

  const heightAt = (x: number, z: number): number => {
    const { distance, roadY, s } = probe(x, z);
    const rise = smoothstep(options.hillStart, options.hillFull, distance);
    const hills = hillNoise(x * options.hillScale, z * options.hillScale, options.seed) - 0.3;
    // Each zone says how much of the hills it keeps near the road (the valley floor is flat).
    const relief = rise > 0 ? reliefFrom(weightsAt(s), distance) : 1;
    return roadY - options.roadbedDrop + rise * hills * options.hillHeight * relief;
  };

  return {
    probe,
    within: index.within,
    heightAt,
    bounds: {
      minX: minX - options.margin,
      maxX: maxX + options.margin,
      minZ: minZ - options.margin,
      maxZ: maxZ + options.margin,
    },
  };
}

/** Index cells are this many metres wide: a few road samples (5 m apart) to a cell. */
const INDEX_CELL = 48;
/** Farther than this beyond the road's own box, ask every sample: it is rare and still exact. */
const INDEX_FAR = 1500;

interface RoadIndex {
  /** Index and squared distance of the nearest sample; the lower index wins a tie. */
  nearest(x: number, z: number): { at: number; d2: number };
  within(x: number, z: number, radius: number): boolean;
}

/**
 * A grid over the road's samples, so a question about a point looks at the cells around it, not
 * at every sample of the road. Answers are exactly what a scan of every sample would give.
 */
function createRoadIndex(samples: readonly TrackSample[]): RoadIndex {
  let minX = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxZ = -Infinity;
  for (const p of samples) {
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minZ = Math.min(minZ, p.z);
    maxZ = Math.max(maxZ, p.z);
  }
  const cols = Math.floor((maxX - minX) / INDEX_CELL) + 1;
  const rows = Math.floor((maxZ - minZ) / INDEX_CELL) + 1;
  const cellOf = (p: TrackSample): number =>
    Math.floor((p.z - minZ) / INDEX_CELL) * cols + Math.floor((p.x - minX) / INDEX_CELL);
  // Compressed rows: every cell's samples, in sample order, one after another.
  const start = new Int32Array(cols * rows + 1);
  for (const p of samples) start[cellOf(p) + 1]!++;
  for (let c = 0; c < cols * rows; c++) start[c + 1]! += start[c]!;
  const fill = start.slice(0, cols * rows);
  const items = new Int32Array(samples.length);
  samples.forEach((p, i) => {
    const c = cellOf(p);
    items[fill[c]!++] = i;
  });

  const scanAll = (x: number, z: number): { at: number; d2: number } => {
    let best = Infinity;
    let at = 0;
    for (let i = 0; i < samples.length; i++) {
      const p = samples[i] as TrackSample;
      const d2 = (p.x - x) ** 2 + (p.z - z) ** 2;
      if (d2 < best) {
        best = d2;
        at = i;
      }
    }
    return { at, d2: best };
  };

  /** How far outside the road's own box a point lies. */
  const outside = (x: number, z: number): number =>
    Math.hypot(Math.max(minX - x, 0, x - maxX), Math.max(minZ - z, 0, z - maxZ));

  /** Visits the cells of ring `r` around cell (cx, cz), stopping early if `visit` says so. */
  const ring = (cx: number, cz: number, r: number, visit: (c: number) => boolean): boolean => {
    for (let dz = -r; dz <= r; dz++) {
      const j = cz + dz;
      if (j < 0 || j >= rows) continue;
      const edge = Math.abs(dz) === r;
      for (let dx = -r; dx <= r; dx += edge || r === 0 ? 1 : 2 * r) {
        const i = cx + dx;
        if (i >= 0 && i < cols && visit(j * cols + i)) return true;
      }
    }
    return false;
  };

  const nearest = (x: number, z: number): { at: number; d2: number } => {
    if (outside(x, z) > INDEX_FAR) return scanAll(x, z);
    // The query's own cell may be off the grid; clamp, and let the rings make up the distance.
    const cx = Math.min(cols - 1, Math.max(0, Math.floor((x - minX) / INDEX_CELL)));
    const cz = Math.min(rows - 1, Math.max(0, Math.floor((z - minZ) / INDEX_CELL)));
    let best = Infinity;
    let at = -1;
    const look = (c: number): boolean => {
      for (let k = start[c]!; k < start[c + 1]!; k++) {
        const i = items[k]!;
        const p = samples[i] as TrackSample;
        const d2 = (p.x - x) ** 2 + (p.z - z) ** 2;
        if (d2 < best || (d2 === best && i < at)) {
          best = d2;
          at = i;
        }
      }
      return false;
    };
    const rings = Math.max(cols, rows);
    for (let r = 0; r <= rings; r++) {
      ring(cx, cz, r, look);
      // Anything in a ring still to come is at least r whole cells away.
      if (at >= 0 && Math.sqrt(best) <= r * INDEX_CELL) break;
    }
    return { at, d2: best };
  };

  const within = (x: number, z: number, radius: number): boolean => {
    const slack = outside(x, z);
    if (slack > radius) return false;
    const cx = Math.min(cols - 1, Math.max(0, Math.floor((x - minX) / INDEX_CELL)));
    const cz = Math.min(rows - 1, Math.max(0, Math.floor((z - minZ) / INDEX_CELL)));
    const r2 = radius * radius;
    const reach = Math.ceil(radius / INDEX_CELL) + 1;
    const hit = (c: number): boolean => {
      for (let k = start[c]!; k < start[c + 1]!; k++) {
        const p = samples[items[k]!] as TrackSample;
        if ((p.x - x) ** 2 + (p.z - z) ** 2 <= r2) return true;
      }
      return false;
    };
    for (let r = 0; r <= reach; r++) if (ring(cx, cz, r, hit)) return true;
    return false;
  };

  return { nearest, within };
}
