import { NO_SHELTER, type Shelter } from './shelter';
import { TUNING, type DraftTuning } from './tuning';

export interface TrackPoint {
  readonly s: number;
  readonly d: number;
}

/**
 * Drag reduction for a rider `gapBehind` metres behind another rider whose
 * lateral position differs by `lateralOffset` (the leader's d minus the rider's). Linear from
 * maxReduction at minGap to 0 at maxGap; 0 outside [minGap, maxGap] or when the rider is not
 * within the box's half width of its centre line.
 *
 * In the wind the leader's `shelter` reshapes the box: the centre line swings downwind by
 * shear x gap (the rider sits downwind of the leader, so the leader is at -shear x gap from it), the
 * half width narrows by up to narrowAtFullShear of itself as it swings, and the length scales by the
 * shelter's length. The depth is unchanged. With no shelter the box is today's, exactly.
 */
export function draftReduction(
  gapBehind: number,
  lateralOffset: number,
  t: DraftTuning = TUNING.draft,
  shelter: Shelter = NO_SHELTER,
): number {
  const maxGap = t.maxGap * shelter.length;
  if (gapBehind < t.minGap || gapBehind > maxGap) return 0;
  const half = t.maxLateral * (1 - TUNING.wind.narrowAtFullShear * Math.abs(shelter.shear));
  if (Math.abs(lateralOffset + shelter.shear * gapBehind) >= half) return 0;
  return (t.maxReduction * (maxGap - gapBehind)) / (maxGap - t.minGap);
}

/**
 * Best draft among riders strictly ahead of `self`; ties go to the lowest index. `shelters`, when
 * given, is each of `others`' own shelter (in the same order); without it every leader casts today's box.
 */
export function strongestDraft(
  self: TrackPoint,
  others: readonly TrackPoint[],
  t: DraftTuning = TUNING.draft,
  shelters?: readonly Shelter[],
): { reduction: number; leaderIndex: number | null } {
  let reduction = 0;
  let leaderIndex: number | null = null;
  others.forEach((o, i) => {
    if (o.s <= self.s) return;
    const r = draftReduction(o.s - self.s, o.d - self.d, t, shelters?.[i]);
    if (r > reduction) {
      reduction = r;
      leaderIndex = i;
    }
  });
  return { reduction, leaderIndex };
}
