import { setbackAt } from './widthPlacement';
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
  lateral = Math.abs(setbackAt(track, s, side * lateral));
  const spec = dressingProps.find((p) => p.id === prop);
  const p = toWorld(track, s, side * lateral);
  return {
    prop,
    ...(prop.startsWith('spectator:') ? { lowDetail: true } : {}),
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
export function dressFixtures(
  track: Track,
  data: CourseDressing,
  add: (p: StreetBox) => boolean,
  critical = false,
) {
  for (const p of data.fixtures.filter((p) => (p.critical === true) === critical))
    add({
      ...dressingBox(track, p.prop, p.atM, p.side, p.lateral),
      anchorId: p.id,
      stretch: p.stretch,
      critical: p.critical === true,
    });
}
