import { setbackAt } from './widthPlacement';
import { toWorld } from '../track/query';
import { HALF_WIDTH, shoulderSurface } from './roadMesh';
import type { Track } from '../track/types';
import { roadsideRuns, type RoadsideRun, type SceneryTable, type Side } from './sceneryZones';
import type { TerrainField } from './terrainField';

/*
 * Fences and pole lines are chains: one run along the road at a constant setback, a post at every
 * point, each piece ending exactly where the next begins, the foot of every post on the ground.
 * A chain breaks only where something crosses it (a drive, a side road, a bridge, a canal) and
 * ends there with a post.
 */

export type LineKind = 'wire' | 'rail' | 'pole' | 'guard';

/** One post of a chain: its foot on the ground, and the lap distance it stands abeam of. */
export interface LinePoint {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly s: number;
}

export interface Line {
  readonly kind: LineKind;
  readonly side: Side;
  /** Metres from the centerline. */
  readonly lateral: number;
  readonly points: readonly LinePoint[];
}

/** Something that crosses the lines of a side (0 = both) and so breaks them: lap distance and half-width. */
export interface LineGap {
  readonly side: Side | 0;
  readonly s: number;
  readonly half: number;
}

/** The recipe set that makes each kind of line, and the metres between its posts. */
const KINDS: readonly { kind: LineKind; id: string; spacing: number }[] = [
  { kind: 'wire', id: 'wire-fence', spacing: 4.5 },
  { kind: 'rail', id: 'rail-fence', spacing: 4.8 },
  { kind: 'pole', id: 'utility-pole', spacing: 35.4 },
];

/** A stretch between breaks shorter than this carries no line (a fence is at least three posts, and two poles never stand close together). */
const SHORTEST: Readonly<Record<LineKind, number>> = { wire: 8.6, rail: 9.7, pole: 18, guard: 8 };

/** The laps of [from, to] left after the gaps of one side are taken out, in order. */
function between(
  from: number,
  to: number,
  gaps: readonly LineGap[],
  side: Side,
  shortest: number,
): [number, number][] {
  const mine = gaps
    .filter((g) => g.side === 0 || g.side === side)
    .map((g) => [g.s - g.half, g.s + g.half] as const)
    .sort((a, b) => a[0] - b[0]);
  const out: [number, number][] = [];
  let at = from;
  for (const [a, b] of mine) {
    if (b <= at) continue;
    if (a >= to) break;
    if (a - at >= shortest) out.push([at, a]);
    at = Math.max(at, b);
  }
  if (to - at >= shortest) out.push([at, to]);
  return out;
}

/**
 * The lines of a course: every set of the zones that makes one, with runs that touch across a zone
 * edge joined into one, broken at the gaps, a chain of posts to each stretch left.
 */
export function planLines(
  track: Track,
  field: TerrainField,
  table: SceneryTable,
  gaps: readonly LineGap[],
): Line[] {
  const out: Line[] = [];
  for (const { kind, id, spacing } of KINDS) {
    // Runs of this kind on each side at each setback, in lap order.
    const joined = new Map<string, { side: Side; lateral: number; from: number; to: number }[]>();
    for (const zone of table.zones) {
      for (const run of roadsideRuns(zone, id) as (RoadsideRun & { set: { side: Side | 0 } })[]) {
        for (const side of (run.set.side === 0 ? [-1, 1] : [run.set.side]) as Side[]) {
          const key = `${side}|${run.set.lateral}`;
          const list = joined.get(key) ?? [];
          const last = list[list.length - 1];
          if (last && Math.abs(last.to - run.from) < 1e-6) last.to = run.to;
          else list.push({ side, lateral: run.set.lateral, from: run.from, to: run.to });
          joined.set(key, list);
        }
      }
    }
    for (const runs of joined.values()) {
      for (const run of runs) {
        for (const [a, b] of between(run.from, run.to, gaps, run.side, SHORTEST[kind])) {
          const n = Math.max(1, Math.ceil((b - a) / spacing));
          const points: LinePoint[] = [];
          for (let i = 0; i <= n; i++) {
            const s = a + ((b - a) * i) / n;
            const p = toWorld(track, s, setbackAt(track, s, run.side * run.lateral));
            points.push({ x: p.x, y: field.heightAt(p.x, p.z), z: p.z, s });
          }
          out.push({ kind, side: run.side, lateral: run.lateral, points });
        }
      }
    }
  }
  return out;
}

/** Metres between a guardrail's posts, and how far past the shoulder's edge they stand. */
export const GUARD_GAP = 3.8;
/** Guardrail posts stand this far from the road's centerline: 0.85 m outside the asphalt's edge, as a bale row's rail does. */
export const GUARD_AT = HALF_WIDTH + 0.85;

/**
 * Guardrail on the outside of bends: one chain per stretch hugging the road's edge (`GUARD_AT` from the
 * centerline, on the shoulder's slope, as a bale row's rail is), broken at the gaps.
 */
export function planGuard(
  track: Track,
  field: TerrainField,
  table: SceneryTable,
  gaps: readonly LineGap[],
  stretches: readonly { side: Side; from: number; to: number }[],
): Line[] {
  const out: Line[] = [];
  for (const { side, from, to } of stretches) {
    for (const [a, b] of between(from, to, gaps, side, SHORTEST.guard)) {
      const n = Math.max(1, Math.ceil((b - a) / GUARD_GAP));
      const points: LinePoint[] = [];
      for (let i = 0; i <= n; i++) {
        const s = a + ((b - a) * i) / n;
        const p = toWorld(track, s, setbackAt(track, s, side * GUARD_AT));
        // The foot stands on the shoulder's own surface there (the drawn shoulder falls 0.9 m from the
        // road's level across its width), not down on the lowered ground beyond it.
        points.push({ x: p.x, y: shoulderSurface(table, track, s, GUARD_AT), z: p.z, s });
      }
      out.push({
        kind: 'guard',
        side,
        lateral: GUARD_AT,
        points,
      });
    }
  }
  return out;
}
