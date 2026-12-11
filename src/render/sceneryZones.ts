import { hash2, smoothstep } from './noise';
import type { Stretch } from './trees';

/** The kinds of tree the scenery can plant. */
export const TREE_KINDS = [
  'orchard',
  'almond',
  'valleyOak',
  'foothillOak',
  'grayPine',
  'sierraConifer',
  'redwood',
  'riparian',
  'windbreak',
  'silverSnag',
  'burntSnag',
  'scrub',
] as const;
export type TreeKind = (typeof TREE_KINDS)[number];

/** Trees planted in strict rows and lines rather than scattered: the share of the ground they take. */
export type RowKind = 'orchard' | 'almond' | 'windbreak';

/** Which side of the road: -1 the left, 1 the right (lateral offsets are positive to the right). */
export type Side = -1 | 1;

/** A set of things that stand beside the road (fence, poles, signs…), by the id the prop pass knows. */
export interface RoadsideSet {
  readonly id: string;
  /** Metres between slots along the road. */
  readonly every: number;
  /** The side it stands on, or 0 for both. */
  readonly side: Side | 0;
  /** Metres from the centerline. */
  readonly lateral: number;
  /** One-off lap distances, in place of `every` (those outside the zone are dropped). */
  readonly at?: readonly number[];
  /** How many of a bend-found thing (curve signs, guardrails, bridges) the zone gets. */
  readonly count?: number;
  /** Keep the set inside this part of the lap, metres (default the whole zone). */
  readonly span?: readonly [number, number];
  /** For a set that follows a line away from the road (the interstate): [lap metres, lateral offset] pairs. */
  readonly profile?: readonly (readonly [number, number])[];
}

/** One place for a roadside prop: lap distance, side and lateral offset. */
export interface RoadsideSlot {
  readonly id: string;
  readonly s: number;
  readonly side: Side;
  readonly lateral: number;
}

/** Which far country a zone looks out on: the valley's long low ridge to the west, or hills all round. */
export type BackdropId = 'valley' | 'hills';

/** Which ground palette a zone paints (the terrain colors it by zone). */
export type GroundId =
  | 'coastalFields'
  | 'redwoodFloor'
  | 'dryGold'
  | 'dryPasture'
  | 'townLot'
  | 'cityPaving'
  | 'parkingPaving'
  | 'hayGrain'
  | 'orchardFloor'
  | 'fieldPatchwork'
  | 'hillGrass'
  // Hill grass in spring: green, with the same darker folds (Berkeley Hills).
  | 'springGrass';

/**
 * What one stretch of road looks like, as data: easy to retune, nothing in it a renderer has to
 * know by name. `roadside` and `backdrop` are ids the later passes read.
 */
export interface ZoneRecipe {
  readonly id: string;
  readonly ground: GroundId;
  /** Maintained lawn: terrain color without wild tufts or dirt verge bands. */
  readonly mown?: boolean;
  readonly trees: {
    /** Scattered trees: 1 is the old density, 0 none. */
    readonly density: number;
    /** Weights of the scattered kinds (they need not sum to one). */
    readonly mix: Readonly<Partial<Record<TreeKind, number>>>;
    /** Kinds that grow on one side of the road only (the creek's trees are on the left). */
    readonly sideOnly?: Readonly<Partial<Record<TreeKind, Side>>>;
    /** The oaks are in spring leaf: the fresher green looks of `SPRING_LOOKS`. Absent: as always. */
    readonly spring?: boolean;
  };
  /** Rows and lines: 0 to 1, how much of the ground they take. */
  readonly rows: Readonly<Partial<Record<RowKind, number>>>;
  /** Where a row share thins to, over `rowsFade` metres from the zone's start (an orchard giving way to hill). */
  readonly rowsEnd?: Readonly<Partial<Record<RowKind, number>>>;
  readonly rowsFade?: number;
  /** How much wider and taller the rows' trees are drawn here than their kind (a walnut wall). */
  readonly rowSize?: Stretch;
  /** Metres from the centerline to the first row of trees (default 15). */
  readonly rowFirst?: number;
  /** The road's shoulder: its color and how far out it runs from the centerline (default today's dirt, 8.5 m). */
  readonly shoulder?: { readonly color: number; readonly out: number };
  /**
   * How much of the hill height the ground keeps here: `mult` within `reach` metres of the road,
   * giving way to the full hills over the next 100 m. Default: the hills as they are.
   */
  readonly relief?: { readonly mult: number; readonly reach: number };
  /** Low scrub mounds: 0 none, 1 thick. */
  readonly scrub?: number;
  /** Existing field-crop kit, independent of seasonal ground tint. */
  readonly crops?: boolean;
  /** Rows that are planted on one side of the road only. */
  readonly rowSide?: Readonly<Partial<Record<RowKind, Side>>>;
  /** A side's share of the rows' ground, on top of the zone's share (the right side's orchard comes in parts). */
  readonly rowSideShare?: Readonly<Partial<Record<Side, number>>>;
  readonly roadside: readonly RoadsideSet[];
  readonly backdrop: BackdropId;
}

export interface SceneryZone {
  /** Lap metres. */
  readonly from: number;
  readonly to: number;
  readonly recipe: ZoneRecipe;
}

export interface SceneryTable {
  readonly zones: readonly SceneryZone[];
  /** Metres over which one zone gives way to the next, centred on their boundary. */
  readonly blend: number;
  /** A circuit's table: the last zone gives way to the first across the join, as any two neighbours do. */
  readonly wraps: boolean;
}

export interface ZoneWeight {
  readonly zone: SceneryZone;
  readonly weight: number;
}

export const DEFAULT_BLEND = 60;

/** Zones must run end to end, each longer than nothing. */
export function makeTable(
  zones: readonly SceneryZone[],
  blend = DEFAULT_BLEND,
  wraps = false,
): SceneryTable {
  if (zones.length === 0) throw new RangeError('a scenery table needs a zone');
  zones.forEach((z, i) => {
    if (!(z.to > z.from)) throw new RangeError(`zone ${i} has no length`);
    const prev = zones[i - 1];
    if (prev && prev.to !== z.from)
      throw new RangeError(`zone ${i} does not start where ${i - 1} ends`);
  });
  return { zones, blend, wraps };
}

/** The zone that holds `s` (the first or last for a distance off either end). */
export function zoneAt(table: SceneryTable, s: number): SceneryZone {
  const { zones } = table;
  for (const z of zones) if (s < z.to) return z;
  return zones[zones.length - 1] as SceneryZone;
}

/**
 * How much of each zone is in force at `s`: the zones' shares, summing to one. Away from a
 * boundary that is one zone whole; across one it is a smooth ramp over `blend` metres.
 */
export function zoneWeights(table: SceneryTable, s: number): ZoneWeight[] {
  const { zones, blend, wraps } = table;
  const half = blend / 2;
  const last = zones.length - 1;
  const end = (zones[last] as SceneryZone).to;
  // How far past each boundary `s` is: 0 before the ramp, 1 after it. Weight i = step(i) - step(i+1).
  // A circuit has one more boundary, the join: its ramp is half at the start of the lap, half at the end.
  const past = (i: number): number => {
    if (i <= 0) return wraps ? smoothstep(-half, half, s) : 1;
    if (i > last) return wraps ? smoothstep(end - half, end + half, s) : 0;
    const at = (zones[i] as SceneryZone).from;
    return smoothstep(at - half, at + half, s);
  };
  const out: ZoneWeight[] = [];
  zones.forEach((zone, i) => {
    let weight = past(i) - past(i + 1);
    if (wraps && i === 0) weight += past(last + 1);
    if (wraps && i === last) weight += 1 - past(0);
    if (weight > 1e-9) out.push({ zone, weight });
  });
  return out;
}

/** Scattered-tree density at `s`, blended across a boundary. */
export function blendedDensity(table: SceneryTable, s: number): number {
  return zoneWeights(table, s).reduce((t, z) => t + z.weight * z.zone.recipe.trees.density, 0);
}

/** One zone's row share at `s`: its start value, fading to its end value over `rowsFade` metres. */
function zoneRowShare(zone: SceneryZone, s: number, kind: RowKind): number {
  const { rows, rowsEnd, rowsFade } = zone.recipe;
  const start = rows[kind] ?? 0;
  const end = rowsEnd?.[kind];
  if (end === undefined || !rowsFade) return start;
  const t = Math.min(1, Math.max(0, (s - zone.from) / rowsFade));
  return start + (end - start) * t;
}

/** The share of the ground a kind of row takes at `s`, blended. */
export function rowShare(table: SceneryTable, s: number, kind: RowKind): number {
  return zoneWeights(table, s).reduce((t, z) => t + z.weight * zoneRowShare(z.zone, s, kind), 0);
}

/** How wide and tall the rows' trees are drawn at `s`, blended across a boundary. */
export function rowStretch(table: SceneryTable, s: number): Stretch {
  let width = 0;
  let height = 0;
  for (const { zone, weight } of zoneWeights(table, s)) {
    width += weight * (zone.recipe.rowSize?.width ?? 1);
    height += weight * (zone.recipe.rowSize?.height ?? 1);
  }
  return { width, height };
}

/** Scrub density at `s`, blended. */
export function scrubDensity(table: SceneryTable, s: number): number {
  return zoneWeights(table, s).reduce((t, z) => t + z.weight * (z.zone.recipe.scrub ?? 0), 0);
}

/**
 * Which scattered tree stands at `s`, given a draw `u` in [0, 1) from the caller's hash (so the
 * same place always grows the same tree): the zone mixes, weighted by how much of each is in
 * force. Null where nothing grows.
 */
export function pickTreeKind(
  table: SceneryTable,
  s: number,
  u: number,
  side?: Side,
): TreeKind | null {
  const total = new Map<TreeKind, number>();
  for (const { zone, weight } of zoneWeights(table, s)) {
    const { mix, density, sideOnly } = zone.recipe.trees;
    const sum = TREE_KINDS.reduce((t, k) => t + (mix[k] ?? 0), 0);
    if (sum <= 0 || density <= 0) continue;
    for (const k of TREE_KINDS) {
      const bound = sideOnly?.[k];
      if (side !== undefined && bound !== undefined && bound !== side) continue;
      const share = ((mix[k] ?? 0) / sum) * weight * density;
      if (share > 0) total.set(k, (total.get(k) ?? 0) + share);
    }
  }
  const sum = [...total.values()].reduce((t, v) => t + v, 0);
  if (sum <= 0) return null;
  let at = u * sum;
  let last: TreeKind | null = null;
  for (const k of TREE_KINDS) {
    const v = total.get(k);
    if (!v) continue;
    last = k;
    at -= v;
    if (at < 0) return k;
  }
  return last;
}

/**
 * Where a roadside set stands in a zone: every `every` metres from half a gap in, on its side or
 * on both, with a small deterministic stagger in s. The prop pass reads these; nothing here draws.
 */
export function roadsideSlots(zone: SceneryZone, id: string): RoadsideSlot[] {
  return zone.recipe.roadside.filter((r) => r.id === id).flatMap((set) => setSlots(zone, set));
}

/** The stretch of lap a set covers in a zone, for sets that run along the road (a creek) instead of standing at slots. */
export interface RoadsideRun {
  readonly set: RoadsideSet;
  readonly side: Side;
  readonly from: number;
  readonly to: number;
}

/** Every set called `id` in a zone as a run: its side (the left for both), and the laps it spans in the zone. */
export function roadsideRuns(zone: SceneryZone, id: string): RoadsideRun[] {
  return zone.recipe.roadside
    .filter((set) => set.id === id)
    .map((set) => ({
      set,
      side: (set.side === 0 ? -1 : set.side) as Side,
      from: Math.max(zone.from, set.span?.[0] ?? zone.from),
      to: Math.min(zone.to, set.span?.[1] ?? zone.to),
    }))
    .filter((run) => run.to > run.from);
}

function setSlots(zone: SceneryZone, set: RoadsideSet): RoadsideSlot[] {
  const id = set.id;
  const seed = [...id].reduce((t, c) => t + c.charCodeAt(0), 0);
  const out: RoadsideSlot[] = [];
  const sides: readonly Side[] = set.side === 0 ? [-1, 1] : [set.side];
  const [lo, hi] = [
    Math.max(zone.from, set.span?.[0] ?? zone.from),
    Math.min(zone.to, set.span?.[1] ?? zone.to),
  ];
  if (set.at) {
    for (const s of set.at) {
      if (s < lo || s >= hi) continue;
      for (const side of sides) out.push({ id, s, side, lateral: set.lateral });
    }
    return out;
  }
  if (set.every <= 0) return out;
  for (let n = 0; lo + (n + 0.5) * set.every < hi; n++) {
    for (const side of sides) {
      const stagger = (hash2(n, side, seed) - 0.5) * set.every * 0.3;
      const s = lo + (n + 0.5) * set.every + stagger;
      out.push({ id, s: Math.min(hi - 1e-6, Math.max(lo, s)), side, lateral: set.lateral });
    }
  }
  return out;
}

/** Today's shoulder: dirt, 8.5 m from the centerline. */
const DEFAULT_SHOULDER = { color: 0xb48a56, out: 8.5 } as const;

/** The shoulder at `s`: color and width mixed by how much of each zone is in force. */
export function shoulderAt(table: SceneryTable, s: number): { color: number; out: number } {
  const weights = zoneWeights(table, s);
  const first = weights[0];
  if (weights.length === 1 && first) return { ...(first.zone.recipe.shoulder ?? DEFAULT_SHOULDER) };
  let r = 0;
  let g = 0;
  let b = 0;
  let out = 0;
  for (const { zone, weight } of weights) {
    const sh = zone.recipe.shoulder ?? DEFAULT_SHOULDER;
    r += ((sh.color >> 16) & 255) * weight;
    g += ((sh.color >> 8) & 255) * weight;
    b += (sh.color & 255) * weight;
    out += sh.out * weight;
  }
  return { color: (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(b), out };
}

/** How much of the far country at `s` is the hills profile (0 valley, 1 hills), blended across zones. */
export function hillsShare(table: SceneryTable, s: number): number {
  return zoneWeights(table, s).reduce(
    (t, z) => t + (z.zone.recipe.backdrop === 'hills' ? z.weight : 0),
    0,
  );
}

/** Metres over which the ground's relief changes from one zone's to the next's. */
export const RELIEF_BLEND = 150;

/**
 * The share of the hills' height the ground keeps at lap distance `s`, `distance` metres from the
 * road: each zone's own multiplier (flat near the road, the hills beyond its reach), mixed over
 * `RELIEF_BLEND` metres across a zone edge.
 */
export function reliefAt(table: SceneryTable, s: number, distance: number): number {
  const wide = table.blend === RELIEF_BLEND ? table : { ...table, blend: RELIEF_BLEND };
  return reliefFrom(zoneWeights(wide, s), distance);
}

/** The same, from zone weights already worked out (the terrain asks a hundred thousand times). */
export function reliefFrom(weights: readonly ZoneWeight[], distance: number): number {
  let total = 0;
  for (const { zone, weight } of weights) {
    const relief = zone.recipe.relief;
    if (!relief) {
      total += weight;
      continue;
    }
    total +=
      weight *
      (relief.mult + (1 - relief.mult) * smoothstep(relief.reach, relief.reach + 100, distance));
  }
  return total;
}
