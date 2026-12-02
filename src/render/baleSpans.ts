import { pieces } from '../track/course';
import type { Track } from '../track/types';
import { findBends } from './roadside';
import type { Side } from './sceneryZones';

/*
 * Where the hay bales stand along a bale row: seven stacks at the row's sharpest bend. The renderer
 * draws them there, and the words of a hit follow the same spans (a bale where the stacks stand,
 * the guardrail everywhere else along the row), so the two cannot drift apart.
 */

/** Stacks at a row's sharpest corner, and how far apart they stand along the road, metres. */
export const STACKS = 7;
export const STACK_GAP = 1.1;
/** A bale is a metre long, set half a bale along in its upper course: the span reaches this far past a stack's centre. */
const REACH = 1.0;

export interface BaleSpan {
  readonly side: Side;
  /** The lap range of the row it stands in. */
  readonly row: { readonly from: number; readonly to: number };
  /** The lap distance of the stacks' middle (the row's sharpest bend). */
  readonly centre: number;
  /** The lap range the stacks cover, bales' ends included. */
  readonly from: number;
  readonly to: number;
}

const cache = new WeakMap<Track, BaleSpan[]>();

/** The stacks of every bale row of the course. */
export function baleSpans(track: Track): BaleSpan[] {
  const known = cache.get(track);
  if (known) return known;
  const spans = pieces(track.course, 'bales').map((row) => {
    const [bend] = findBends(track, row.from, row.to, 1, 50);
    const centre = bend?.peak ?? (row.from + row.to) / 2;
    const half = ((STACKS - 1) / 2) * STACK_GAP + REACH;
    return {
      side: row.side as Side,
      row: { from: row.from, to: row.to },
      centre,
      from: centre - half,
      to: centre + half,
    };
  });
  cache.set(track, spans);
  return spans;
}

/** What a rider at lap distance `s` hits at a bale row's wall: the hay bales, the guardrail, or nothing (not in a row). */
export function wallAt(track: Track, s: number): 'bale' | 'rail' | null {
  let inRow = false;
  for (const span of baleSpans(track)) {
    if (s < span.row.from || s > span.row.to) continue;
    inRow = true;
    if (s >= span.from && s <= span.to) return 'bale';
  }
  return inRow ? 'rail' : null;
}
