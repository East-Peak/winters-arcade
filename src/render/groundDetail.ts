import {
  BufferGeometry,
  Float32BufferAttribute,
  Mesh,
  MeshLambertMaterial,
  Sphere,
  Vector3,
} from 'three';
import { toWorld } from '../track/query';
import type { Track } from '../track/types';
import type { BakeJob } from './bakery';
import { fieldAt, groundColorAt } from './groundPalettes';
import { MeshBuilder, type Vec3 } from './meshBuilder';
import { hash2 } from './noise';
import { roadsideRuns, shoulderAt, zoneWeights, type SceneryTable } from './sceneryZones';
import type { Strip } from './roadside';
import type { TerrainField } from './terrainField';
import { surfaceAt } from './terrainMesh';

/*
 * What the ground shows close up, laid over the terrain after the first frame (the bakery builds it in chunks of
 * the lap): a soft verge where the shoulder meets the field, dry-grass tufts and wildflower patches within 25 m of
 * the road, and furrows in the farm fields of the valley. The terrain's own facets (12 m) stay; this is what breaks
 * them up where the eye lands first.
 */

/** A chunk is this many metres of the lap (its own mesh: one draw call, culled whole). */
export const DETAIL_CHUNK = 250;
/**
 * Tufts and flowers (0.3 to 0.6 m) are left undrawn beyond this distance from the camera, metres: past it they are
 * under a pixel and only cost triangles. They are drawn in this many pieces to a chunk, each culled on its own.
 */
export const GROWTH_REACH = 130;
export const GROWTH_PIECES = 4;
/** Tufts and flowers grow out to this lateral distance from the road, metres. */
export const TUFT_REACH = 25;
const TUFT_STEP = 4;
/** Colour patches lie out to this lateral distance, metres. */
export const PATCH_REACH = 40;
const PATCH_STEP = 9;
const FLOWER_STEP = 14;
const VERGE_STEP = 4;
/** The verge: a darker band at the shoulder's edge, a paler one beyond it (lateral widths, metres). */
const VERGE_BANDS = [
  { width: 1.4, shade: 0.8 },
  { width: 2.0, shade: 0.9 },
] as const;
const ROW_SPACING = 6;
const ROW_WIDTH = 2.7;
const ROW_BLOCK = 24;
const ROW_NEAR = 14;
const ROW_FAR = 150;
/** The grounds the farm fields lie on. */
const FARM = new Set(['hayGrain', 'dryPasture']);
/** Row crops: tomato green, bean green, a gray-green. */
const CROP_GREEN = [0x6c9a3c, 0x5f8a38, 0x7ba348] as const;
/** A road bending more than this (1 / radius, per metre: a radius of 400 m) is too tight for rows across it. */
export const TIGHT = 1 / 400;
/** Details lie this far above the ground as drawn, metres. */
const LIFT = 0.12;

const TUFT_TONES = [0xeed592, 0xe2c476, 0xf3e0a6] as const;
/** What a patch is pulled toward: pale straw, dark earth, bare dirt, a touch of green, dry rust. */
const PATCH_TINTS = [0xeed9a0, 0x7a5f3a, 0xa8895a, 0x9aa254, 0xb07a48] as const;
/** The ditch is laid in pieces this long, metres, and holds the creek's own water colour. */
const DITCH_STEP = 4;
const DITCH_WATER = 0x5b8c92;
/** The same in spring (the ground is `springGrass`): fresh green tufts, patches of green, earth and buttercup. */
const SPRING_TUFT_TONES = [0x8bb552, 0x7aa545, 0x9cc060] as const;
const SPRING_PATCH_TINTS = [0x9cc060, 0x4f7430, 0x8a7a4a, 0x7fae50, 0xd9d070] as const;
/** The share of flower places that bloom: a dry summer's, and a spring's. */
const FLOWER_SHARE = 0.42;
const SPRING_FLOWER_SHARE = 0.7;
const isSpring = (table: SceneryTable, s: number): boolean => {
  const recipe = zoneWeights(table, s)[0]?.zone.recipe;
  return recipe?.ground === 'springGrass' || recipe?.id === 'nevada-city-hill-town';
};
const FLOWERS = [0xf0c020, 0xf4f0e0, 0x7e55a8, 0xe8761c] as const;

export interface DetailInput {
  readonly track: Track;
  readonly field: TerrainField;
  readonly table: SceneryTable;
  readonly strips: readonly Strip[];
  /** Ground taken by something else (a building, a pad). */
  readonly clear: (x: number, z: number) => boolean;
}

export interface Spot {
  readonly s: number;
  /** Signed metres from the centerline. */
  readonly lateral: number;
  readonly x: number;
  readonly z: number;
  readonly size: number;
  readonly color: number;
}
export interface VergeBand {
  readonly s0: number;
  readonly s1: number;
  readonly side: 1 | -1;
  readonly from: number;
  readonly to: number;
  readonly shade: number;
  readonly band: 0 | 1;
  readonly color: number;
}
export interface RowStripe {
  readonly s0: number;
  readonly s1: number;
  readonly side: 1 | -1;
  /** Lateral extent, metres (positive). */
  readonly l0: number;
  readonly l1: number;
  readonly s: number;
  readonly lateral: number;
  readonly color: number;
  readonly shade: number;
}
export interface DetailPlan {
  readonly verges: VergeBand[];
  readonly tufts: Spot[];
  readonly flowers: Spot[];
  readonly rows: RowStripe[];
  readonly patches: Patch[];
  readonly ditches: DitchPiece[];
}
/** A piece of the irrigation ditch: the water, or one of its banks, a quad on the ground. */
export interface DitchPiece {
  readonly part: 'water' | 'bank';
  readonly s0: number;
  readonly s1: number;
  readonly side: 1 | -1;
  readonly from: number;
  readonly to: number;
  readonly color: number;
  readonly shade: number;
}
export interface Patch {
  readonly s: number;
  readonly lateral: number;
  readonly x: number;
  readonly z: number;
  readonly radius: number;
  readonly color: number;
}

/** The chunks of a lap: [from, to) spans of `DETAIL_CHUNK`, the last running to the end. */
export function detailChunks(length: number): { from: number; to: number }[] {
  const out: { from: number; to: number }[] = [];
  for (let from = 0; from < length; from += DETAIL_CHUNK)
    out.push({ from, to: from + DETAIL_CHUNK });
  return out;
}

const groundOf = (table: SceneryTable, s: number): string =>
  zoneWeights(table, s)[0]?.zone.recipe.ground ?? 'dryGold';
/** Grounds that carry no detail: the shaded orchard floor and the town's lots. */
const BARE = new Set(['orchardFloor', 'townLot', 'cityPaving', 'parkingPaving']);
const bareAt = (table: SceneryTable, s: number): boolean => {
  const recipe = zoneWeights(table, s)[0]?.zone.recipe;
  return recipe?.mown === true || BARE.has(recipe?.ground ?? 'dryGold');
};

/** What lies on the ground in (s, side, lateral span): a drive or a track laid down. */
function onStrip(
  strips: readonly Strip[],
  s: number,
  side: number,
  l0: number,
  l1: number,
  pad: number,
): boolean {
  return strips.some(
    (st) =>
      Math.sign(st.side) === side &&
      Math.abs(st.s - s) < st.width / 2 + pad &&
      st.from < l1 + pad &&
      st.to > l0 - pad,
  );
}

/**
 * Everything the ground shows between `from` and `to`, as the plan to fill and the steps that fill it, one after another
 * in a fixed order. A step is a feature of one side of the road (or a block of the farm fields): small enough for the
 * bakery to stop between steps, which is why the plan is not made in one piece.
 */
export function planDetailSteps(
  input: DetailInput,
  from: number,
  to: number,
): { plan: DetailPlan; steps: (() => void)[] } {
  const { track, table, strips, clear } = input;
  const plan: DetailPlan = {
    verges: [],
    tufts: [],
    flowers: [],
    rows: [],
    patches: [],
    ditches: [],
  };
  const steps: (() => void)[] = [];
  const colorAt = (s: number, x: number, z: number): number => groundColorAt(table, s, x, z, 1);
  const spot = (
    s: number,
    side: 1 | -1,
    lateral: number,
    size: number,
    color: number,
  ): Spot | null => {
    const p = toWorld(track, s, side * lateral);
    if (clear(p.x, p.z) || onStrip(strips, s, side, lateral, lateral, 0.8)) return null;
    return { s, lateral: side * lateral, x: p.x, z: p.z, size, color };
  };
  for (const side of [-1, 1] as const) {
    steps.push(() => {
      // The soft verge, in runs of 8 m.
      for (let s = Math.ceil(from / VERGE_STEP) * VERGE_STEP; s < to; s += VERGE_STEP) {
        if (bareAt(table, s + VERGE_STEP / 2)) continue;
        const out = shoulderAt(table, s + VERGE_STEP / 2).out;
        let l = out;
        VERGE_BANDS.forEach(({ width, shade }, band) => {
          const mid = toWorld(track, s + VERGE_STEP / 2, side * (l + width / 2));
          if (
            !clear(mid.x, mid.z) &&
            !onStrip(strips, s + VERGE_STEP / 2, side, l, l + width, VERGE_STEP / 2)
          ) {
            plan.verges.push({
              s0: s,
              s1: s + VERGE_STEP,
              side,
              from: l,
              to: l + width,
              shade,
              band: band as 0 | 1,
              color: colorAt(s, mid.x, mid.z),
            });
          }
          l += width;
        });
      }
    });
    steps.push(() => {
      // Dry-grass tufts, thick near the road and thinning out to 25 m.
      for (let i = Math.ceil(from / TUFT_STEP); i * TUFT_STEP < to; i++) {
        const base = i * TUFT_STEP;
        if (bareAt(table, base)) continue;
        const out = shoulderAt(table, base).out;
        const n = 2 + (hash2(i, side, 52) < 0.5 ? 1 : 0) + (hash2(i, side, 53) < 0.2 ? 1 : 0);
        for (let k = 0; k < n; k++) {
          const s = base + (hash2(i, k + side * 7, 54) - 0.5) * TUFT_STEP;
          if (s < from || s >= to) continue;
          const lateral = out + 1.8 + hash2(i, k + side * 7, 55) ** 1.4 * (TUFT_REACH - out - 1.8);
          const tones = isSpring(table, base) ? SPRING_TUFT_TONES : TUFT_TONES;
          const straw = tones[Math.floor(hash2(i, k, 56) * tones.length)]!;
          const at = toWorld(track, s, side * lateral);
          // Softer: the straw tone half way to the ground's own.
          const tone = mixColor(colorAt(s, at.x, at.z), straw, 0.55);
          const t = spot(s, side, lateral, 0.28 + 0.3 * hash2(i, k, 57), tone);
          if (t) plan.tufts.push(t);
        }
      }
    });
    steps.push(() => {
      // Patches of colour on the ground near the road, hexagons of a slightly different tone (paler, darker, bare dirt,
      // a touch of green), so the 12 m facets are not the first thing the eye reads.
      for (let i = Math.ceil(from / PATCH_STEP); i * PATCH_STEP < to; i++) {
        const base = i * PATCH_STEP;
        if (bareAt(table, base)) continue;
        const out = shoulderAt(table, base).out;
        const count = hash2(i, side, 90) < 0.5 ? 1 : 2;
        for (let k = 0; k < count; k++) {
          const s = base + hash2(i, k + side * 3, 91) * PATCH_STEP;
          if (s < from || s >= to) continue;
          const lateral = out + 2.4 + hash2(i, k + side * 3, 92) ** 1.3 * (PATCH_REACH - out - 2.4);
          const p = toWorld(track, s, side * lateral);
          if (clear(p.x, p.z) || onStrip(strips, s, side, lateral - 4, lateral + 4, 1)) continue;
          const tints = isSpring(table, base) ? SPRING_PATCH_TINTS : PATCH_TINTS;
          const tint = tints[Math.floor(hash2(i, k + side * 3, 93) * tints.length)]!;
          const color = mixColor(colorAt(s, p.x, p.z), tint, 0.18 + 0.3 * hash2(i, k, 94));
          plan.patches.push({
            s,
            lateral: side * lateral,
            x: p.x,
            z: p.z,
            radius: 2.2 + hash2(i, k, 95) * 3.8,
            color,
          });
        }
      }
    });
    steps.push(() => {
      // Wildflower patches: five to eight blooms of one color in a patch about 4 m across.
      for (let i = Math.ceil(from / FLOWER_STEP); i * FLOWER_STEP < to; i++) {
        const base = i * FLOWER_STEP;
        const share = isSpring(table, base) ? SPRING_FLOWER_SHARE : FLOWER_SHARE;
        if (bareAt(table, base) || hash2(i, side, 58) > share) continue;
        const out = shoulderAt(table, base).out;
        const centre = out + 3 + hash2(i, side, 59) * (TUFT_REACH - out - 6);
        const color = FLOWERS[Math.floor(hash2(i, side, 60) * FLOWERS.length)]!;
        const sc = base + (hash2(i, side, 61) - 0.5) * FLOWER_STEP * 0.6;
        const count = 5 + Math.floor(hash2(i, side, 62) * 4);
        for (let k = 0; k < count; k++) {
          const a = hash2(i, k + side * 11, 63) * Math.PI * 2;
          const r = Math.sqrt(hash2(i, k + side * 11, 64)) * 2.2;
          const s = sc + Math.cos(a) * r;
          if (s < from || s >= to) continue;
          const lateral = Math.min(TUFT_REACH, Math.max(out + 1.6, centre + Math.sin(a) * r));
          const f = spot(s, side, lateral, 0.32 + 0.16 * hash2(i, k, 65), color);
          if (f) plan.flowers.push(f);
        }
      }
    });
    // The farm fields: tilled ground (dark furrows), stubble (pale lines), row crops (green rows), and fallow (a
    // paler patch), in blocks of 24 m, each field its own kind and turned its own way (along the road or across it).
    const s0 = Math.floor(from / ROW_BLOCK) * ROW_BLOCK;
    for (let bs = s0; bs < to; bs += ROW_BLOCK) {
      steps.push(() => {
        for (let bl = ROW_NEAR; bl < ROW_FAR; bl += ROW_BLOCK) {
          const [sc, lc] = [bs + ROW_BLOCK / 2, bl + ROW_BLOCK / 2];
          if (sc < from || sc >= to) continue;
          if (bareAt(table, sc) || !FARM.has(groundOf(table, sc))) continue;
          const p = toWorld(track, sc, side * lc);
          const field = fieldAt(p.x, p.z);
          const h = hash2(field, 0, 67);
          if (h < 0.15) continue;
          if (clear(p.x, p.z) || onStrip(strips, sc, side, bl, bl + ROW_BLOCK, ROW_BLOCK / 2))
            continue;
          const ground = colorAt(sc, p.x, p.z);
          if (h >= 0.82) {
            // Fallow: the whole block a shade paler.
            plan.rows.push({
              s0: bs,
              s1: bs + ROW_BLOCK,
              side,
              l0: bl,
              l1: bl + ROW_BLOCK,
              s: sc,
              lateral: side * lc,
              color: ground,
              shade: 1.14,
            });
            continue;
          }
          const [color, shade] =
            h < 0.38
              ? [ground, 0.58]
              : h < 0.52
                ? [ground, 1.25]
                : [CROP_GREEN[Math.floor(hash2(field, 1, 68) * CROP_GREEN.length)]!, 1];
          // Rows across the road fan out on a bend (their ends spread to the outside): there they run along it.
          let bend = 0;
          for (let q = bs; q <= bs + ROW_BLOCK; q += track.step)
            bend = Math.max(
              bend,
              Math.abs(track.samples[Math.round(q / track.step)]?.curvature ?? 0),
            );
          const along = bend >= TIGHT || hash2(field, 0, 66) < 0.5;
          if (along) {
            // Lines parallel to the road, at lateral multiples of the spacing.
            for (
              let k = Math.ceil((bl - ROW_NEAR) / ROW_SPACING);
              ROW_NEAR + k * ROW_SPACING < bl + ROW_BLOCK;
              k++
            ) {
              const lat = ROW_NEAR + k * ROW_SPACING;
              if (lat < bl) continue;
              plan.rows.push({
                s0: bs,
                s1: bs + ROW_BLOCK,
                side,
                l0: lat - ROW_WIDTH / 2,
                l1: lat + ROW_WIDTH / 2,
                s: sc,
                lateral: side * lat,
                color,
                shade,
              });
            }
          } else {
            for (let k = Math.ceil(bs / ROW_SPACING); k * ROW_SPACING < bs + ROW_BLOCK; k++) {
              const sk = k * ROW_SPACING;
              if (sk < bs) continue;
              plan.rows.push({
                s0: sk - ROW_WIDTH / 2,
                s1: sk + ROW_WIDTH / 2,
                side,
                l0: bl,
                l1: bl + ROW_BLOCK,
                s: sk,
                lateral: side * lc,
                color,
                shade,
              });
            }
          }
        }
      });
    }
  }
  // The irrigation ditch: a narrow channel of creek-teal water between two low banks of the ground's own tan, laid in
  // pieces of 4 m end to end (a lane's crossing is left clear: a culvert carries the lane over it).
  steps.push(() => {
    for (const zone of table.zones) {
      for (const run of roadsideRuns(zone, 'ditch')) {
        const [a, b] = [Math.max(run.from, from), Math.min(run.to, to)];
        for (let s = Math.ceil(a / DITCH_STEP) * DITCH_STEP; s + DITCH_STEP <= b; s += DITCH_STEP) {
          const l = run.set.lateral;
          const side = run.side;
          const mid = s + DITCH_STEP / 2;
          const p = toWorld(track, mid, side * l);
          if (clear(p.x, p.z) || onStrip(strips, mid, side, l - 2.4, l + 2.4, DITCH_STEP / 2))
            continue;
          const ground = colorAt(mid, p.x, p.z);
          const piece = { s0: s, s1: s + DITCH_STEP, side };
          plan.ditches.push({
            ...piece,
            part: 'water',
            from: l - 0.75,
            to: l + 0.75,
            color: DITCH_WATER,
            shade: 1,
          });
          plan.ditches.push({
            ...piece,
            part: 'bank',
            from: l - 2.4,
            to: l - 0.75,
            color: ground,
            shade: 0.92,
          });
          plan.ditches.push({
            ...piece,
            part: 'bank',
            from: l + 0.75,
            to: l + 2.4,
            color: ground,
            shade: 0.92,
          });
        }
      }
    }
  });
  return { plan, steps };
}

/** Everything the ground shows between laps `from` and `to`: only what lies in that span (a chunk of the lap). */
export function planDetail(input: DetailInput, from: number, to: number): DetailPlan {
  const { plan, steps } = planDetailSteps(input, from, to);
  for (const step of steps) step();
  return plan;
}

/** Colour `a` moved `t` of the way to colour `b`. */
function mixColor(a: number, b: number, t: number): number {
  const ch = (c: number, sh: number): number => (c >> sh) & 255;
  const at = (sh: number): number => Math.round(ch(a, sh) + (ch(b, sh) - ch(a, sh)) * t);
  return (at(16) << 16) | (at(8) << 8) | at(0);
}

/**
 * The flat ground is drawn in this many steps, in this order: the verges, the ditches, the furrows in three runs, the
 * patches. Each is small enough for the bakery to stop after it.
 */
export const FLAT_STEPS = 6;
/** The part `k` of `n` of a list, the parts end to end making the whole list. */
const share = <T>(list: readonly T[], k: number, n: number): readonly T[] =>
  list.slice(Math.floor((list.length * k) / n), Math.floor((list.length * (k + 1)) / n));

/** The flat ground of the plan as triangles: bands, furrows and patches (the tufts and flowers are `addGrowth`). */
export function addDetail(b: MeshBuilder, plan: DetailPlan, input: DetailInput): void {
  for (let step = 0; step < FLAT_STEPS; step++) addDetailStep(b, plan, input, step);
}

/** One of the `FLAT_STEPS` steps of `addDetail`: all of them in order lay down what `addDetail` does. */
export function addDetailStep(
  b: MeshBuilder,
  plan: DetailPlan,
  input: DetailInput,
  step: number,
): void {
  const { track, field } = input;
  const at = (s: number, side: number, lateral: number, raise = 0): Vec3 => {
    const p = toWorld(track, s, side * lateral);
    return [p.x, surfaceAt(field, p.x, p.z) + LIFT + raise, p.z];
  };
  const flat = (
    side: number,
    s0: number,
    s1: number,
    l0: number,
    l1: number,
    color: number,
    shade: number,
    raise = 0,
  ): void => {
    const [a, c, d, e] = [
      at(s0, side, l0, raise),
      at(s0, side, l1, raise),
      at(s1, side, l1, raise),
      at(s1, side, l0, raise),
    ];
    // Whichever way round the corners came, the front faces up.
    const ny = (c[2] - a[2]) * (d[0] - a[0]) - (c[0] - a[0]) * (d[2] - a[2]);
    if (ny >= 0) b.quad(a, c, d, e, color, shade);
    else b.quad(e, d, c, a, color, shade);
  };
  if (step === 0)
    for (const v of plan.verges) flat(v.side, v.s0, v.s1, v.from, v.to, v.color, v.shade);
  if (step === 1)
    for (const d of plan.ditches)
      flat(d.side, d.s0, d.s1, d.from, d.to, d.color, d.shade, d.part === 'water' ? 0.05 : 0);
  if (step >= 2 && step <= 4)
    for (const r of share(plan.rows, step - 2, 3))
      flat(r.side, r.s0, r.s1, r.l0, r.l1, r.color, r.shade);
  // A patch is a hexagon of six triangles, its corners each a little off round, laid on the ground.
  for (const p of step === 5 ? plan.patches : []) {
    const ring: Vec3[] = [];
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2 + hash2(p.x, p.z, 96) * 6;
      const r = p.radius * (0.75 + 0.45 * hash2(p.x + k, p.z, 97));
      const [x, z] = [p.x + Math.cos(a) * r, p.z + Math.sin(a) * r];
      ring.push([x, surfaceAt(field, x, z) + 0.05, z]);
    }
    const centre: Vec3 = [p.x, surfaceAt(field, p.x, p.z) + 0.05, p.z];
    for (let k = 0; k < 6; k++) {
      const [a, c] = [ring[k]!, ring[(k + 1) % 6]!];
      // Facing up whichever way round the ring runs.
      const ny = (a[2] - centre[2]) * (c[0] - centre[0]) - (a[0] - centre[0]) * (c[2] - centre[2]);
      if (ny >= 0) b.tri(centre, a, c, p.color);
      else b.tri(centre, c, a, p.color);
    }
  }
}

/** The spans [from, to) of the pieces a chunk's growth is drawn in. */
export function growthSpans(from: number, to: number): [number, number][] {
  const step = (to - from) / GROWTH_PIECES;
  return Array.from({ length: GROWTH_PIECES }, (_, k) => [
    k === 0 ? from : from + k * step,
    k === GROWTH_PIECES - 1 ? to : from + (k + 1) * step,
  ]);
}

/** Tufts as clumps of little cones and flowers as single ones, standing on the ground. */
export function addGrowth(
  b: MeshBuilder,
  tufts: readonly Spot[],
  flowers: readonly Spot[],
  input: DetailInput,
): void {
  const { field } = input;
  for (const t of tufts) {
    // A clump: five blades of different heights close together.
    const y = surfaceAt(field, t.x, t.z);
    for (let k = 0; k < 5; k++) {
      const a = hash2(t.x, t.z, 67 + k) * Math.PI * 2;
      const [dx, dz] = [
        Math.cos(a) * t.size * 0.22 * (k > 0 ? 1 : 0),
        Math.sin(a) * t.size * 0.22 * (k > 0 ? 1 : 0),
      ];
      const h = t.size * (k === 0 ? 1 : 0.7 + 0.25 * hash2(t.x, t.z, 70 + k));
      b.cone([t.x + dx, y - 0.02, t.z + dz], h * 0.26, 0, h, 3, t.color, a);
    }
  }
  for (const f of flowers) {
    const y = surfaceAt(field, f.x, f.z);
    b.cone([f.x, y - 0.02, f.z], f.size * 0.45, 0, f.size, 4, f.color, hash2(f.x, f.z, 68) * 3);
  }
}

/**
 * The ground detail of a lap as meshes to a chunk, each filled by the bakery after the first frame (the planning
 * and the triangles both wait): nothing of it costs the first frame, and the scene culls a mesh by its sphere. The
 * flat ground is one mesh to a chunk; the tufts and flowers are `GROWTH_PIECES` more, which the scene leaves out
 * past `GROWTH_REACH` of the camera.
 */
export function groundDetailJobs(
  input: DetailInput,
  group: { add(m: Mesh): unknown },
  material: MeshLambertMaterial,
): BakeJob[] {
  return detailChunks(input.track.length).map(({ from, to }) => {
    const mid = toWorld(input.track, Math.min(from + DETAIL_CHUNK / 2, input.track.length), 0);
    const centre = new Vector3(mid.x, mid.y, mid.z);
    // Empty until baked, but with a position attribute (the scene reads every mesh's) and a sphere to be culled by.
    const placeholder = (name: string, radius: number, reach?: number): Mesh => {
      const empty = new BufferGeometry();
      empty.setAttribute('position', new Float32BufferAttribute([], 3));
      const mesh = new Mesh(empty, material);
      mesh.name = name;
      mesh.userData.far = true;
      if (reach !== undefined) mesh.userData.reach = reach;
      // Where the mesh will be, so the scene can cull it before it is built.
      mesh.geometry.boundingSphere = new Sphere(centre.clone(), radius);
      group.add(mesh);
      return mesh;
    };
    const flatMesh = placeholder('ground-detail', DETAIL_CHUNK / 2 + ROW_FAR + 40);
    const spans = growthSpans(from, to);
    const growthMeshes = spans.map(() =>
      placeholder('ground-growth', DETAIL_CHUNK / 2 + TUFT_REACH + 40, GROWTH_REACH),
    );
    // The plan is filled step by step, then the flat ground and each growth piece laid down in steps of their own, then
    // each mesh built: every unit is short, so the bakery can stop between any two of them.
    const { plan, steps } = planDetailSteps(input, from, to);
    const flatBuilder = new MeshBuilder();
    const growthBuilders = spans.map(() => new MeshBuilder());
    let flat: BufferGeometry | null = null;
    const growth: BufferGeometry[] = [];
    return {
      centre,
      units: [
        ...steps,
        ...Array.from(
          { length: FLAT_STEPS },
          (_, k) => () => addDetailStep(flatBuilder, plan, input, k),
        ),
        () => {
          flat = flatBuilder.build();
        },
        ...spans.flatMap(([a, z], k) => [
          () =>
            addGrowth(
              growthBuilders[k]!,
              plan.tufts.filter((t) => t.s >= a && t.s < z),
              plan.flowers.filter((f) => f.s >= a && f.s < z),
              input,
            ),
          () => {
            growth[k] = growthBuilders[k]!.build();
          },
        ]),
      ],
      finish: () => {
        flatMesh.geometry = flat!;
        flatMesh.geometry.computeBoundingSphere();
        growthMeshes.forEach((mesh, k) => {
          mesh.geometry = growth[k]!;
          mesh.geometry.computeBoundingSphere();
        });
      },
    };
  });
}
