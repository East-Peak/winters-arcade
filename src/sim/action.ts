import { canAttack, type Effort } from './effort';
import { TUNING, type FeedTuning } from './tuning';
import type { TrackPoint } from './draft';

export interface Feed {
  readonly handUpS: number;
  readonly halfLength: number;
  readonly minLateral: number;
}

/**
 * Inclusive on both bounds: within halfLength of the hand-up and on the soigneurs' side.
 * There is no limit on the right: a rider out on the dirt shoulder is nearer to the
 * soigneurs, not further, so they still get their bottle (the painted strip stops at the tarmac).
 */
export function inFeedWindow(
  rider: TrackPoint,
  feed: Partial<Feed> & Pick<Feed, 'handUpS'>,
  t: FeedTuning = TUNING.feed,
): boolean {
  const halfLength = feed.halfLength ?? t.halfLength;
  const minLateral = feed.minLateral ?? t.minLateral;
  return Math.abs(rider.s - feed.handUpS) <= halfLength && rider.d >= minLateral;
}

/** The patch of road where the hand-up reaches a rider: what the strip on the tarmac paints. */
export function catchWindow(
  handUpS: number,
  t: FeedTuning = TUNING.feed,
): { readonly from: number; readonly to: number; readonly lateral: number } {
  return { from: handUpS - t.halfLength, to: handUpS + t.halfLength, lateral: t.minLateral };
}

export interface ActionContext {
  readonly effort: Effort;
  /** Being held by the moto. */
  readonly held: boolean;
}

/** The single contextual button: the boost, unless there is none to burn or the ref has you. */
export function contextAction(ctx: ActionContext): 'attack' | 'none' {
  if (ctx.held) return 'none';
  return canAttack(ctx.effort) ? 'attack' : 'none';
}
