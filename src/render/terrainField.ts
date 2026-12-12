import { toWorld } from '../track/query';
import { registeredLook } from './defaultLook';
import { frontageAt } from './frontageLook';
import { realAt } from './frontagePlan';
import type { GroundId } from './sceneryZones';
import type { Track, TrackSample } from '../track/types';
import { hillNoise, smoothstep } from './noise';
import { lakeGroundAt, lakeFrames } from './lakes';
import { canalCut, creekCut, planCanals, planCreeks, WATER_REACH } from './waterways';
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
  groundAt?(x: number, z: number): GroundId | undefined;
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
  const reliefZones = makeTable(zones.zones, RELIEF_BLEND, zones.wraps);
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

  const smoothY = createRoadLevel(
    samples,
    {
      minX: minX - options.margin,
      maxX: maxX + options.margin,
      minZ: minZ - options.margin,
      maxZ: maxZ + options.margin,
    },
    (s, distance) => reliefFrom(weightsAt(s), distance),
  );

  const creeks = planCreeks(zones);
  const canals = planCanals(zones);
  // Reservoirs: the ground is cut down to the water, out to the far shore (past the water reach).
  const lakes = lakeFrames(track);

  const heightAt = (x: number, z: number): number => {
    const near = index.nearest(x, z);
    const sample = samples[near.at] as TrackSample;
    const found = { distance: Math.sqrt(near.d2), roadY: sample.y, s: sample.s };
    const { distance, s } = found;
    // Close to the road the ground is the road's own level. Farther out it follows a smooth level
    // worked out from all the road near, not the nearest sample's: where two stretches of road at
    // different heights are near each other, the nearest one flips along a line, and the ground
    // would step by the difference there (a cliff) if it followed it.
    let roadY = found.roadY;
    const rise = smoothstep(options.hillStart, options.hillFull, distance);
    const hills = hillNoise(x * options.hillScale, z * options.hillScale, options.seed) - 0.3;
    // Each zone says how much of the hills it keeps near the road (the valley floor is flat).
    let relief = rise > 0 ? reliefFrom(weightsAt(s), distance) : 1;
    if (distance > LEVEL_FROM) {
      // The same for the relief, which would also step where the nearest road changes zone.
      const smooth = smoothY(x, z);
      const k = smoothstep(LEVEL_FROM, LEVEL_FULL, distance) * smooth.fork;
      roadY += (smooth.level - roadY) * k;
      relief += (smooth.relief - relief) * k;
    }
    let height = roadY - options.roadbedDrop + rise * hills * options.hillHeight * relief;
    if (distance < WATER_REACH) {
      // Water: a creek's shallow bed is cut into the ground, and a canal's strip is cut down to its lining's top.
      const lateral =
        (x - sample.x) * Math.cos(sample.heading) + (z - sample.z) * Math.sin(sample.heading);
      height -= creekCut(creeks, sample.s, lateral);
      const canal = canalCut(track, canals, sample.s, lateral);
      if (canal && height > canal.level) height -= (height - canal.level) * canal.weight;
    }
    if (!lakes.empty) height = lakeGroundAt(lakes, x, z, height);
    return height;
  };

  const frontage = registeredLook(track.course.id)?.frontage;
  return {
    ...(frontage
      ? {
          groundAt: (x: number, z: number): GroundId | undefined => {
            const nearest = probe(x, z);
            if (nearest.distance > 40) return undefined;
            const p = toWorld(track, nearest.s, 0);
            const side = (x - p.x) * Math.cos(p.heading) + (z - p.z) * Math.sin(p.heading);
            const cls = frontageAt(frontage, realAt(track, nearest.s), side);
            return cls === 'residential' ||
              cls === 'school/park/green' ||
              cls === 'commercial/office-park'
              ? track.course.id === 'nevada-city'
                ? 'redwoodFloor'
                : 'springGrass'
              : undefined;
          },
        }
      : {}),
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

/** The ground leaves the nearest road's level for the smooth level between these distances from it. */
const LEVEL_FROM = 25;
const LEVEL_FULL = 80;
/** The grid of the smooth road level: cell width, how far a road sample counts, and how soft its pull is. */
const LEVEL_CELL = 64;
const LEVEL_REACH = 700;
const LEVEL_SOFT = 40;
/** Another stretch of road counts when more than this of lap away; the fork fades between these distances to it. */
const FORK_GAP = 300;
const FORK_NEAR = 560;
const FORK_FAR = 760;

/**
 * The level of the road as a smooth surface over the country: at each grid point the road samples
 * within reach, each pulling with the inverse cube of its distance (softened near itself), and
 * bilinear between the points. Where one stretch of road is alone (`fork` 0) it is the road's own level, as it always was;
 * between two stretches at different heights it slopes from one to the other.
 */
function createRoadLevel(
  samples: readonly TrackSample[],
  box: { minX: number; maxX: number; minZ: number; maxZ: number },
  reliefOf: (s: number, distance: number) => number,
): (x: number, z: number) => { level: number; relief: number; fork: number } {
  const cols = Math.ceil((box.maxX - box.minX) / LEVEL_CELL) + 2;
  const rows = Math.ceil((box.maxZ - box.minZ) / LEVEL_CELL) + 2;
  const level = new Float32Array(cols * rows);
  const relief = new Float32Array(cols * rows);
  // How much a point is between two stretches of road (0 alone, 1 with another stretch close by).
  const fork = new Float32Array(cols * rows);
  // About 20m apart is plenty here; corner densification must not multiply
  // the terrain work along an entire long course. Five-meter tracks retain stride 4.
  const spacing = samples.length > 1 ? samples[1]!.s - samples[0]!.s : 20;
  const stride = Math.max(1, Math.round(20 / spacing));
  const sparse = samples.filter((_, i) => i % stride === 0);
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const [x, z] = [box.minX + i * LEVEL_CELL, box.minZ + j * LEVEL_CELL];
      let sum = 0;
      let reliefSum = 0;
      let weights = 0;
      let nearest = Infinity;
      let nearY = 0;
      let nearS = 0;
      for (const p of sparse) {
        const d2 = (p.x - x) ** 2 + (p.z - z) ** 2;
        if (d2 < nearest) {
          nearest = d2;
          nearY = p.y;
          nearS = p.s;
        }
        if (d2 > LEVEL_REACH * LEVEL_REACH) continue;
        const w = (d2 + LEVEL_SOFT * LEVEL_SOFT) ** -1.5;
        sum += w * p.y;
        reliefSum += w * reliefOf(p.s, Math.sqrt(d2));
        weights += w;
      }
      // The nearest road of another stretch (more than 300 m of lap away from the nearest sample).
      let other = Infinity;
      for (const p of sparse) {
        if (Math.abs(p.s - nearS) <= FORK_GAP) continue;
        const d2 = (p.x - x) ** 2 + (p.z - z) ** 2;
        if (d2 < other) {
          other = d2;
        }
      }
      level[j * cols + i] = weights > 0 ? sum / weights : nearY;
      relief[j * cols + i] = weights > 0 ? reliefSum / weights : 1;
      fork[j * cols + i] = 1 - smoothstep(FORK_NEAR, FORK_FAR, Math.sqrt(other));
    }
  }
  const lerp2 = (grid: Float32Array, x: number, z: number): number => {
    const fx = Math.min(cols - 1.001, Math.max(0, (x - box.minX) / LEVEL_CELL));
    const fz = Math.min(rows - 1.001, Math.max(0, (z - box.minZ) / LEVEL_CELL));
    const [i, j] = [Math.floor(fx), Math.floor(fz)];
    const [tx, tz] = [fx - i, fz - j];
    const at = (a: number, b: number): number => grid[b * cols + a] as number;
    return (
      (at(i, j) * (1 - tx) + at(i + 1, j) * tx) * (1 - tz) +
      (at(i, j + 1) * (1 - tx) + at(i + 1, j + 1) * tx) * tz
    );
  };
  return (x, z) => ({
    level: lerp2(level, x, z),
    relief: lerp2(relief, x, z),
    fork: lerp2(fork, x, z),
  });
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

  /** The nearest sample by rings of cells around the point: exact, and slow far from the road. */
  const nearestByRings = (x: number, z: number): { at: number; d2: number } => {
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

  // For a query, the samples that could be the nearest of any point in its cell: those within
  // (distance from the cell's middle to the road) + the cell's diagonal. Worked out once a cell, the
  // first time it is asked; a query then looks at a few dozen samples whatever its distance.
  // Points in the cell's corner are at most HALF_DIAGONAL from its middle, so a sample that is the
  // nearest to one is within d(middle) + 2 * HALF_DIAGONAL of the middle.
  const PAD = Math.ceil(INDEX_FAR / INDEX_CELL);
  const ecols = cols + 2 * PAD;
  const erows = rows + 2 * PAD;
  const candidates: (Int32Array | undefined)[] = new Array(ecols * erows);
  const HALF_DIAGONAL = (INDEX_CELL * Math.SQRT2) / 2;
  const candidatesOf = (ex: number, ez: number): Int32Array => {
    const key = ez * ecols + ex;
    let list = candidates[key];
    if (!list) {
      const mx = minX + (ex - PAD + 0.5) * INDEX_CELL;
      const mz = minZ + (ez - PAD + 0.5) * INDEX_CELL;
      const reach = Math.sqrt(nearestByRings(mx, mz).d2) + 2 * HALF_DIAGONAL;
      const r2 = reach * reach;
      const found: number[] = [];
      for (let i = 0; i < samples.length; i++) {
        const p = samples[i] as TrackSample;
        if ((p.x - mx) ** 2 + (p.z - mz) ** 2 <= r2) found.push(i);
      }
      list = Int32Array.from(found);
      candidates[key] = list;
    }
    return list;
  };

  const nearest = (x: number, z: number): { at: number; d2: number } => {
    if (outside(x, z) > INDEX_FAR) return scanAll(x, z);
    const ex = Math.floor((x - minX) / INDEX_CELL) + PAD;
    const ez = Math.floor((z - minZ) / INDEX_CELL) + PAD;
    const list = candidatesOf(ex, ez);
    let best = Infinity;
    let at = -1;
    // In sample order with a strict comparison, so the lowest index wins a tie, as a scan would.
    for (let k = 0; k < list.length; k++) {
      const i = list[k] as number;
      const p = samples[i] as TrackSample;
      const d2 = (p.x - x) ** 2 + (p.z - z) ** 2;
      if (d2 < best) {
        best = d2;
        at = i;
      }
    }
    return { at, d2: best };
  };

  const within = (x: number, z: number, radius: number): boolean =>
    nearest(x, z).d2 <= radius * radius;

  return { nearest, within };
}
