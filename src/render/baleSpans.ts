import { pieces } from '../track/course';
import type { Track } from '../track/types';
import { PERSON_SCALE } from './personBody';
import { findBends } from './roadside';
import type { Side } from './sceneryZones';

/*
 * Where the hay bales stand along a bale row: seven stacks at the row's sharpest bend. The renderer
 * draws them there, and the words of a hit follow the same spans (a bale where the stacks stand,
 * the guardrail everywhere else along the row), so the two cannot drift apart.
 */

/** A bale is a real one (1 m long, 0.5 m deep and high) at the riders' scale, so it stands as tall as they do. */
export const BALE_LENGTH = PERSON_SCALE;
export const BALE_DEPTH = 0.5 * PERSON_SCALE;
/** The upper course of a stack is set half a bale along, as stacked bales are. */
export const COURSE_SHIFT = BALE_LENGTH / 2;
/** Stacks at a row's sharpest corner, and how far apart they stand along the road, metres (a little over a bale's length). */
export const STACKS = 7;
export const STACK_GAP = 1.1 * PERSON_SCALE;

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
    // The lower course's first bale starts half a bale before the first stack; the upper course's last ends
    // half a bale (its length) plus the shift past the last stack.
    const reach = ((STACKS - 1) / 2) * STACK_GAP;
    return {
      side: row.side as Side,
      row: { from: row.from, to: row.to },
      centre,
      from: centre - reach - BALE_LENGTH / 2,
      to: centre + reach + BALE_LENGTH / 2 + COURSE_SHIFT,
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
