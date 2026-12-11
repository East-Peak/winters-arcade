import { setbackAt } from './widthPlacement';
import { toWorld } from '../track/query';
import type { Track } from '../track/types';
import { hash2, valueNoise } from './noise';
import {
  blendedDensity,
  pickTreeKind,
  rowStretch,
  scrubDensity,
  rowShare,
  roadsideRuns,
  roadsideSlots,
  type RowKind,
  type SceneryTable,
  type Side,
  zoneAt,
  type TreeKind,
} from './sceneryZones';
import type { TerrainField } from './terrainField';
import { TREE_SHAPES, treeJitter, type Stretch } from './trees';

/** Which side of the road a point is on, by the nearest sample's heading. */
export function sideOf(track: Track, s: number, x: number, z: number): Side {
  const p = track.samples[Math.min(track.samples.length - 1, Math.round(s / track.step))];
  if (!p) return 1;
  return (x - p.x) * Math.cos(p.heading) + (z - p.z) * Math.sin(p.heading) < 0 ? -1 : 1;
}

/** Is this ground taken by something else (a building, the interstate)? */
export type Clear = (x: number, z: number, crown?: number) => boolean;
const never: Clear = () => false;

/** One tree to plant: where, which kind, and the jitter that makes it its own. */
export interface PlannedTree {
  readonly kind: TreeKind;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** Lap distance of the nearest road sample. */
  readonly s: number;
  readonly scale: number;
  readonly yaw: number;
  readonly variant: 0 | 1;
  /** Drawn wider or taller than its kind (a zone's tall walnut walls). */
  readonly stretch?: Stretch;
}

/** A tree in a row: the place in the grid it keeps. */
export interface RowTree extends PlannedTree {
  readonly lateral: number;
}

/** Scattered trees keep at least this far from the road centerline, metres. */
export const SCATTER_KEEP_OUT = 13;
/** Orchard and windbreak rows keep at least this far. */
export const ROW_KEEP_OUT = 12;
/** The room left between a crown's edge and the road's edge, metres. */
const CROWN_CLEARANCE = 2.5;
const HALF_ROAD = 3.5;

const SCATTER_SPACING = 30;
const ORCHARD_GAP = 9;
const ORCHARD_ROWS = 7;
/** Grid steps to an orchard block (180 m). */
const ORCHARD_BLOCK = 20;
const ORCHARD_FIRST = 15;
/** Rows farther out than this keep every other tree along the road: far rows cost the least to thin. */
const THIN_BEYOND = 20;
/** Rows farther out than this keep one tree in three. */
const THIN_FAR = 45;
const SCRUB_SPACING = 14;
const SCRUB_KEEP_OUT = 25;
const WINDBREAK_GAP = 7;
const WINDBREAK_SEGMENT = 90;

/**
 * Trees scattered over the hills, as many as each zone's density says and of the kinds its mix
 * says, blended across zone edges. The old rule (a noise gate and a 40 percent skip, off the
 * road by 13 m and out to 300 m) is the density-1 case.
 */
export function planScatter(
  field: TerrainField,
  table: SceneryTable,
  track: Track,
  keepClear: Clear = never,
): PlannedTree[] {
  const { minX, maxX, minZ, maxZ } = field.bounds;
  const out: PlannedTree[] = [];
  const spacing = track.course.id === 'nevada-city' ? 10 : SCATTER_SPACING;
  for (let gz = minZ; gz < maxZ; gz += spacing) {
    for (let gx = minX; gx < maxX; gx += spacing) {
      const i = Math.round(gx / spacing);
      const j = Math.round(gz / spacing);
      const patch = valueNoise(gx / 210, gz / 210, 9);
      if (patch < 0.42 - 0.3) continue;
      // Density 1 skips 40 percent of the places, as the oaks always did; none skips all.
      const skip = hash2(i, j, 3);
      const x = gx + (hash2(i, j, 1) - 0.5) * spacing;
      const z = gz + (hash2(i, j, 2) - 0.5) * spacing;
      const probe = field.probe(x, z);
      if (probe.distance < SCATTER_KEEP_OUT || probe.distance > 300) continue;
      const density = blendedDensity(table, probe.s);
      // The patches of bare ground close up where a zone asks for more than the old density.
      if (patch < 0.42 - 0.3 * Math.min(1, Math.max(0, (density - 0.8) / 0.7))) continue;
      if (skip < 1 - 0.6 * Math.min(1.6, density)) continue;
      // Rows of an orchard hold the ground: no oak stands among them.
      if (rowShare(table, probe.s, 'orchard') > 0.5 && probe.distance < 80) continue;
      const kind = pickTreeKind(table, probe.s, hash2(i, j, 8), sideOf(track, probe.s, x, z));
      if (!kind) continue;
      const jitter = treeJitter(kind, i, j);
      if (probe.distance < TREE_SHAPES[kind].crown * jitter.scale + HALF_ROAD + CROWN_CLEARANCE) {
        continue;
      }
      if (keepClear(x, z, TREE_SHAPES[kind].crown * jitter.scale)) continue;
      out.push({ kind, x, y: field.heightAt(x, z) - 0.3, z, s: probe.s, ...jitter });
    }
  }
  return out;
}

/** The share of a row kind at `s` on a course: its zones', or, where none plants any, the fallback span's. */
function shareOf(
  table: SceneryTable,
  kind: RowKind,
  s: number,
  fallback: { from: number; to: number } | null,
): number {
  const planted = table.zones.some((z) => (z.recipe.rows[kind] ?? 0) > 0);
  if (planted) return rowShare(table, s, kind);
  return fallback && s >= fallback.from && s <= fallback.to ? 1 : 0;
}

interface OrchardShares {
  readonly orchard: number;
  readonly almond: number;
  readonly total: number;
}

function orchardShares(
  table: SceneryTable,
  s: number,
  fallback: { from: number; to: number } | null,
): OrchardShares {
  const orchard = shareOf(table, 'orchard', s, fallback);
  const almond = rowShare(table, s, 'almond');
  return { orchard, almond, total: Math.min(1, orchard + almond) };
}

/** Is any orchard block planted within `reach` metres of lap distance `s`, on either side? */
export function orchardNear(table: SceneryTable, s: number, reach: number): boolean {
  const first = Math.floor((s - reach) / ORCHARD_GAP / ORCHARD_BLOCK);
  const last = Math.floor((s + reach) / ORCHARD_GAP / ORCHARD_BLOCK);
  for (let block = first; block <= last; block++) {
    const centre = orchardShares(table, (block + 0.5) * ORCHARD_BLOCK * ORCHARD_GAP, null);
    const bound = zoneAt(table, (block + 0.5) * ORCHARD_BLOCK * ORCHARD_GAP).recipe;
    for (const side of [-1, 1] as const) {
      if (hash2(block, side, 15) < centre.total * (bound.rowSideShare?.[side] ?? 1)) return true;
    }
  }
  return false;
}

/**
 * Orchard rows: a strict grid, trees every 9 m along the road in seven rows a side, wherever the
 * zones plant them. A course whose zones plant none can still ask for a span (the old feed-zone
 * orchard).
 */
export function planOrchard(
  track: Track,
  field: TerrainField,
  table: SceneryTable,
  fallback: { from: number; to: number } | null,
  keepClear: Clear = never,
): RowTree[] {
  const out: RowTree[] = [];
  const shares = (s: number): OrchardShares => orchardShares(table, s, fallback);
  for (let n = 0; n * ORCHARD_GAP <= track.length; n++) {
    const s = n * ORCHARD_GAP;
    const here = shares(s);
    if (here.total <= 0) continue;
    // Blocks of 20 grid steps: a block is wholly planted or wholly bare, thinning tree by tree
    // only where the zone's share is falling away.
    const block = Math.floor(n / ORCHARD_BLOCK);
    // A circuit's last block is judged where the lap still is its own: its middle may lie past the
    // join, where the zones are already giving way to the first of the lap.
    const middle = Math.min(
      (block + 0.5) * ORCHARD_BLOCK * ORCHARD_GAP,
      table.wraps ? track.length - table.blend / 2 : Infinity,
    );
    const centre = shares(middle);
    const bound = zoneAt(table, s).recipe.rowSide?.orchard;
    for (const side of [-1, 1] as const) {
      if (bound !== undefined && bound !== side) continue;
      const sideShare = zoneAt(table, middle).recipe.rowSideShare;
      if (hash2(block, side, 15) >= centre.total * (sideShare?.[side] ?? 1)) continue;
      const thin = Math.min(1, here.total / Math.max(centre.total, 1e-9));
      const kind = hash2(block, side, 14) * here.total < here.almond ? 'almond' : 'orchard';
      const first = zoneAt(table, s).recipe.rowFirst ?? ORCHARD_FIRST;
      const stretch = rowStretch(table, s);
      for (let row = 0; row < ORCHARD_ROWS; row++) {
        const offset = first + row * ORCHARD_GAP;
        if (offset > THIN_BEYOND && offset <= THIN_FAR && n % 2 === 1) continue;
        if (offset > THIN_FAR && n % 3 !== 0) continue;
        const lateral = setbackAt(track, s, side * offset);
        const k = n * 31 + row * side;
        if (thin < 1 && hash2(k, row, 11) >= thin) continue;
        const p = toWorld(track, s, lateral);
        if (field.probe(p.x, p.z).distance < ROW_KEEP_OUT) continue;
        const jitter = treeJitter(kind, k, row);
        const wide = kind === 'orchard' ? stretch.width : 1;
        if (keepClear(p.x, p.z, TREE_SHAPES[kind].crown * jitter.scale * wide)) continue;
        out.push({
          kind,
          x: p.x,
          y: field.heightAt(p.x, p.z) - 0.2,
          z: p.z,
          s,
          lateral,
          scale: jitter.scale,
          yaw: jitter.yaw,
          variant: (row + n) % 2 === 0 ? 1 : 0,
          // The size is for walnuts; an almond block stands as it is.
          ...(kind === 'orchard' ? { stretch } : {}),
        });
      }
    }
  }
  return out;
}

/**
 * Windbreaks: slim dark trees every 7 m in a line beside the road, in 90 m runs, on the side and
 * at the offset the run's hash picks. Past an orchard's rows where there are any.
 */
export function planWindbreaks(
  track: Track,
  field: TerrainField,
  table: SceneryTable,
  keepClear: Clear = never,
): RowTree[] {
  const out: RowTree[] = [];
  for (let n = 0; n * WINDBREAK_GAP <= track.length; n++) {
    const s = n * WINDBREAK_GAP;
    const run = Math.floor(s / WINDBREAK_SEGMENT);
    const share = rowShare(table, (run + 0.5) * WINDBREAK_SEGMENT, 'windbreak');
    if (share <= 0) continue;
    for (const side of [-1, 1] as const) {
      if (hash2(run, side, 12) >= share) continue;
      const offset = rowShare(table, s, 'orchard') > 0.01 ? 78 : 28 + 12 * hash2(run, side, 13);
      const lateral = setbackAt(track, s, side * offset);
      const p = toWorld(track, s, lateral);
      if (field.probe(p.x, p.z).distance < ROW_KEEP_OUT) continue;
      const jitter = treeJitter('windbreak', n, side);
      if (keepClear(p.x, p.z, TREE_SHAPES.windbreak.crown * jitter.scale)) continue;
      out.push({
        kind: 'windbreak',
        x: p.x,
        y: field.heightAt(p.x, p.z) - 0.2,
        z: p.z,
        s,
        lateral,
        ...jitter,
      });
    }
  }
  return out;
}

/** Oaks in a grove stand within this of its centre, metres. */
const GROVE_RADIUS = 15;

/**
 * Small groves of oaks where the recipes put them ('oak-grove' sets): five to nine of the valley and foothill
 * oaks, a crown's room apart, around a centre off the road. The empty stretches of a course have a few to break
 * up the open grass.
 */
export function planGroves(
  track: Track,
  field: TerrainField,
  table: SceneryTable,
  keepClear: Clear = never,
): PlannedTree[] {
  const out: PlannedTree[] = [];
  for (const zone of table.zones) {
    for (const slot of roadsideSlots(zone, 'oak-grove')) {
      const centre = toWorld(track, slot.s, setbackAt(track, slot.s, slot.side * slot.lateral));
      const count = 5 + Math.floor(hash2(Math.round(slot.s), slot.side, 41) * 5);
      const placed: PlannedTree[] = [];
      for (let k = 0; k < count * 8 && placed.length < count; k++) {
        const a = hash2(Math.round(slot.s), k, 42) * Math.PI * 2;
        const r = Math.sqrt(hash2(Math.round(slot.s), k, 43)) * GROVE_RADIUS;
        const x = centre.x + Math.cos(a) * r;
        const z = centre.z + Math.sin(a) * r;
        const kind: TreeKind = hash2(Math.round(slot.s), k, 44) < 0.6 ? 'valleyOak' : 'foothillOak';
        const jitter = treeJitter(kind, Math.round(slot.s), k);
        const probe = field.probe(x, z);
        const crown = TREE_SHAPES[kind].crown * jitter.scale;
        if (probe.distance < crown + HALF_ROAD + CROWN_CLEARANCE + 3) continue;
        // A crown's room (a little less, so a grove closes up) from the oaks already in it.
        const crowded = placed.some(
          (o) => Math.hypot(o.x - x, o.z - z) < (TREE_SHAPES[o.kind].crown * o.scale + crown) * 0.6,
        );
        if (crowded || keepClear(x, z, crown)) continue;
        placed.push({ kind, x, y: field.heightAt(x, z) - 0.3, z, s: probe.s, ...jitter });
      }
      out.push(...placed);
    }
  }
  return out;
}

/**
 * Low scrub mounds on the slopes where the zones ask for them (the climb and descent), off the
 * road by 7 m and out to 70 m.
 */
export function planScrub(
  field: TerrainField,
  table: SceneryTable,
  track: Track,
  keepClear: Clear = never,
): PlannedTree[] {
  const { minX, minZ } = field.bounds;
  const out: PlannedTree[] = [];
  // Only the cells near the road within a zone that wants scrub are looked at, not the whole box.
  const wanting = table.zones.filter((z) => (z.recipe.scrub ?? 0) > 0);
  if (wanting.length === 0) return out;
  const cells = new Map<number, readonly [number, number]>();
  const reach = Math.ceil(70 / SCRUB_SPACING);
  const stride = Math.max(1, Math.round(10 / track.step));
  for (let n = 0; n < track.samples.length; n += stride) {
    const p = track.samples[n];
    if (!p) continue;
    const near = wanting.some((z) => p.s >= z.from - table.blend && p.s <= z.to + table.blend);
    if (!near) continue;
    const ci = Math.floor((p.x - minX) / SCRUB_SPACING);
    const cj = Math.floor((p.z - minZ) / SCRUB_SPACING);
    for (let dj = -reach; dj <= reach; dj++) {
      for (let di = -reach; di <= reach; di++) {
        cells.set((cj + dj) * 100003 + (ci + di), [ci + di, cj + dj]);
      }
    }
  }
  for (const [key, [ci, cj]] of [...cells].sort((a, b) => a[0] - b[0])) {
    void key;
    const gx = minX + ci * SCRUB_SPACING;
    const gz = minZ + cj * SCRUB_SPACING;
    const i = Math.round(gx / SCRUB_SPACING);
    const j = Math.round(gz / SCRUB_SPACING);
    if (valueNoise(gx / 120, gz / 120, 17) < 0.35) continue;
    const x = gx + (hash2(i, j, 21) - 0.5) * SCRUB_SPACING;
    const z = gz + (hash2(i, j, 22) - 0.5) * SCRUB_SPACING;
    const probe = field.probe(x, z);
    if (probe.distance < SCRUB_KEEP_OUT || probe.distance > 70) continue;
    if (keepClear(x, z, 1)) continue;
    const density = scrubDensity(table, probe.s);
    if (density <= 0 || hash2(i, j, 23) >= density * 0.3) continue;
    // A clump: three to five mounds within a few metres of the centre.
    const count = 3 + Math.floor(hash2(i, j, 24) * 3);
    for (let m = 0; m < count; m++) {
      const angle = hash2(i, j * 7 + m, 25) * Math.PI * 2;
      const r = m === 0 ? 0 : 1.4 + hash2(i, j * 7 + m, 26) * 1.6;
      const mx = x + Math.cos(angle) * r;
      const mz = z + Math.sin(angle) * r;
      if (field.probe(mx, mz).distance < SCRUB_KEEP_OUT || keepClear(mx, mz, 1)) continue;
      out.push({
        kind: 'scrub',
        x: mx,
        y: field.heightAt(mx, mz) - 0.1,
        z: mz,
        s: probe.s,
        ...treeJitter('scrub', i * 7 + m, j),
      });
    }
  }
  return out;
}

/**
 * The creek's trees: a line of riparian trees (and an oak now and then) every 11 m along the bank,
 * a few metres either way of the creek's meander, with a second, sparser line behind. Wherever a
 * zone has a `creek-trees` set; the trees keep off the road.
 */
export function planCreekTrees(
  track: Track,
  field: TerrainField,
  table: SceneryTable,
  keepClear: Clear = never,
): PlannedTree[] {
  const out: PlannedTree[] = [];
  for (const zone of table.zones) {
    for (const run of roadsideRuns(zone, 'creek-trees')) {
      for (let n = Math.ceil(run.from / CREEK_GAP); n * CREEK_GAP <= run.to; n++) {
        const s = n * CREEK_GAP;
        if (s < zone.from || s >= zone.to) continue;
        const bank = run.set.lateral + creekMeander(s);
        for (const [k, offset, keep] of [
          [0, (hash2(n, 1, 61) - 0.5) * 8, 1],
          [1, 11 + hash2(n, 2, 61) * 6, 0.45],
        ] as const) {
          if (hash2(n, k, 62) >= keep) continue;
          const lateral = setbackAt(track, s, run.side * (bank + offset));
          const p = toWorld(track, s, lateral);
          if (field.probe(p.x, p.z).distance < ROW_KEEP_OUT) continue;
          const kind: TreeKind = hash2(n, k, 63) < 0.72 ? 'riparian' : 'valleyOak';
          const jitter = treeJitter(kind, n * 3 + k, 5);
          if (keepClear(p.x, p.z, TREE_SHAPES[kind].crown * jitter.scale)) continue;
          out.push({ kind, x: p.x, y: field.heightAt(p.x, p.z) - 0.2, z: p.z, s, ...jitter });
        }
      }
    }
  }
  return out;
}

const CREEK_GAP = 11;

/** How far the creek wanders from its mean offset at lap distance `s`, metres. */
export function creekMeander(s: number): number {
  return 4 * Math.sin(s / 53) + 2 * Math.sin(s / 17 + 1);
}
