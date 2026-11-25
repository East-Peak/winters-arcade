import { TUNING, type DraftTuning } from './tuning';

export interface TrackPoint {
  readonly s: number;
  readonly d: number;
}

/**
 * Drag reduction for a rider `gapBehind` metres behind another rider whose
 * lateral position differs by `lateralOffset`. Linear from maxReduction at
 * minGap to 0 at maxGap; 0 outside [minGap, maxGap] or when |lateral| >= maxLateral.
 */
export function draftReduction(
  gapBehind: number,
  lateralOffset: number,
  t: DraftTuning = TUNING.draft,
): number {
  if (gapBehind < t.minGap || gapBehind > t.maxGap) return 0;
  if (Math.abs(lateralOffset) >= t.maxLateral) return 0;
  return (t.maxReduction * (t.maxGap - gapBehind)) / (t.maxGap - t.minGap);
}

/** Best draft among riders strictly ahead of `self`; ties go to the lowest index. */
export function strongestDraft(
  self: TrackPoint,
  others: readonly TrackPoint[],
  t: DraftTuning = TUNING.draft,
): { reduction: number; leaderIndex: number | null } {
  let reduction = 0;
  let leaderIndex: number | null = null;
  others.forEach((o, i) => {
    if (o.s <= self.s) return;
    const r = draftReduction(o.s - self.s, o.d - self.d, t);
    if (r > reduction) {
      reduction = r;
      leaderIndex = i;
    }
  });
  return { reduction, leaderIndex };
}
