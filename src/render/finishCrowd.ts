import { pieces } from '../track/course';
import type { Avoid } from './roadside';
import type { Track } from '../track/types';
import type { FinishCrowd } from './courseLook';
import { dressingBox } from './dressingPlan';
import { roadClear, type StreetBox } from './urbanPlan';

/** Signed lap distance from a finish, so a line at the seam has a crowd on both approaches. */
export function inFinishCrowd(
  length: number,
  finish: number,
  s: number,
  crowd: FinishCrowd,
): boolean {
  const after = (((s - finish) % length) + length) % length;
  return after <= crowd.afterM || after >= length - crowd.beforeM;
}

/** Small, batched low-detail figures; reserve these before buildings and other furniture. */
export function planFinishCrowd(
  track: Track,
  crowd: FinishCrowd,
  avoid: readonly Avoid[] = [],
): StreetBox[] {
  const finish = pieces(track.course, 'finish')[0]?.at;
  if (!track.course.loop || finish === undefined) return [];
  const out: StreetBox[] = [];
  // Keep at most one lap and 52 people even for oversized authoring inputs.
  const before = Math.min(crowd.beforeM, track.length / 2);
  const after = Math.min(crowd.afterM, track.length / 2);
  const count = Math.min(26, Math.max(2, Math.ceil((before + after) / 4)));
  const beforeCount = Math.max(
    1,
    Math.min(count - 1, Math.round((count * before) / (before + after))),
  );
  const offsets = [
    ...Array.from({ length: beforeCount }, (_, i) => (-before * (i + 0.5)) / beforeCount),
    ...Array.from(
      { length: count - beforeCount },
      (_, i) => (after * (i + 0.5)) / (count - beforeCount),
    ),
  ];
  for (const offset of offsets) {
    const s = (((finish + offset) % track.length) + track.length) % track.length;
    for (const side of [-1, 1]) {
      const clearance = avoid.filter(
        (a) =>
          (a.side === 0 || a.side === side) &&
          inFinishCrowd(track.length, a.from, s, { beforeM: 0, afterM: a.to - a.from }),
      );
      const lateral = Math.max(track.roadWidth / 2 + 3.4, ...clearance.map((a) => a.within + 1.2));
      const p = dressingBox(track, 'spectator:clapping', s, side, lateral);
      if (roadClear(track, p, 0.3)) out.push(p);
    }
  }
  return out;
}
