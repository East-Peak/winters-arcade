import type { Track } from '../track/types';
import { toWorld } from '../track/query';
import type { CourseDressing } from './courseDressing';
import type { StreetBox } from './urbanPlan';
import { dressingProps } from './props/courseDressing';
import { hash2 } from './noise';

/** Candidate boxes only: the caller owns the single road/occupancy ledger. */
export function dressingBox(
  track: Track,
  prop: string,
  s: number,
  side: number,
  lateral: number,
): StreetBox {
  const spec = dressingProps.find((p) => p.id === prop);
  const p = toWorld(track, s, side * lateral);
  return {
    prop,
    s,
    lateral: side * lateral,
    x: p.x,
    y: p.y + 0.15,
    z: p.z,
    yaw: Math.atan2(-side * Math.cos(p.heading), -side * Math.sin(p.heading)),
    hx: (spec?.size[0] ?? 2.2) / 2 + 0.02,
    hz: (spec?.size[2] ?? 2.2) / 2 + 0.02,
    variant: Math.floor(hash2(Math.round(s), side, 91) * 12),
  };
}
export function dressFixtures(track: Track, data: CourseDressing, add: (p: StreetBox) => boolean) {
  for (const tent of data.officialTents)
    add(dressingBox(track, 'dressingOfficialTent', tent.atM, tent.side, tent.lateral));
  for (const run of data.banners)
    for (let s = run.fromM; s < run.toM; s += run.everyM)
      for (const side of run.sides) add(dressingBox(track, 'dressingBanner', s, side, 4.25));
  for (const run of data.crowds)
    for (let s = run.fromM; s < run.toM; s += run.everyM)
      for (const side of run.sides) add(dressingBox(track, 'spectator:clapping', s, side, 5.8));
  // Existing roadside cast plus a plain orange flag: no reference likeness or uniform.
  for (const s of data.marshals) {
    add(dressingBox(track, 'spectator:standing', s + 7, 1, 5.8));
    add(dressingBox(track, 'dressingFlag', s + 9, 1, 5.8));
  }
}
