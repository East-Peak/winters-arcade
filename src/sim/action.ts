import { canAttack, type Effort } from './effort';
import { TUNING, type FeedTuning } from './tuning';
import type { TrackPoint } from './draft';

export interface Feed {
  readonly handUpS: number;
  readonly halfLength: number;
  readonly minLateral: number;
}

/** Inclusive on both bounds: within halfLength of the hand-up and on the soigneur's side. */
export function inFeedWindow(
  rider: TrackPoint,
  feed: Partial<Feed> & Pick<Feed, 'handUpS'>,
  t: FeedTuning = TUNING.feed,
): boolean {
  const halfLength = feed.halfLength ?? t.halfLength;
  const minLateral = feed.minLateral ?? t.minLateral;
  return Math.abs(rider.s - feed.handUpS) <= halfLength && rider.d >= minLateral;
}

export interface ActionContext {
  readonly inFeedWindow: boolean;
  readonly bottleTaken: boolean;
  readonly effort: Effort;
  /** Being held by the moto. */
  readonly held: boolean;
}

/** The single contextual button. Priority: grab > attack; nothing while held. */
export function contextAction(ctx: ActionContext): 'grab' | 'attack' | 'none' {
  if (ctx.held) return 'none';
  if (ctx.inFeedWindow && !ctx.bottleTaken) return 'grab';
  return canAttack(ctx.effort) ? 'attack' : 'none';
}
