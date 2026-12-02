import { toWorld } from '../track/query';
import type { Track } from '../track/types';
import { type Arm, planMouth, type Mouth } from './armMesh';
import type { Side } from './sceneryZones';

/** A T where the road turns and a side road leaves on the outside of the bend: the arm, and its stop sign. */
export interface Junction {
  readonly road: Arm;
  readonly mouth: Mouth;
  /** The side of the race road the side road lies on. */
  readonly side: Side;
  /** Lap distance of its mouth. */
  readonly mouthS: number;
  /** The stop sign: on the road's right-hand side as it leaves, 3 m back from the mouth, facing whoever comes down it. */
  readonly sign: { readonly x: number; readonly z: number; readonly yaw: number };
}

/** The side road is this long beyond the race road's edge, metres, and this wide. */
export const SIDE_ROAD_LENGTH = 80;
export const SIDE_ROAD_WIDTH = 6;
/** The sign stands this far back from the mouth along the road, and this far outside its edge. */
const SIGN_BACK = 3;
const SIGN_OUT = 1.3;

/**
 * The side road at a T. Where the race road bends (`bendStart` is where the bend begins, `turn`
 * 1 for a right bend), a side road leaves square to the road on the outside of the bend: a plain
 * strip 6 m wide from the race road's asphalt edge, with flared corners and a stop line. Its stop
 * sign stands on its right-hand side (as one leaves it), 3 m back from the mouth, facing along it.
 */
export function planJunction(
  track: Track,
  bendStart: number,
  turn: Side,
  shoulder: number,
): Junction {
  const side: Side = turn > 0 ? -1 : 1;
  const c = toWorld(track, bendStart, 0);
  // Square to the road, away from it on the outside of the bend.
  const [dx, dz] = [side * Math.cos(c.heading), side * Math.sin(c.heading)];
  const road: Arm = {
    ax: c.x,
    az: c.z,
    bx: c.x + dx * (3.5 + SIDE_ROAD_LENGTH),
    bz: c.z + dz * (3.5 + SIDE_ROAD_LENGTH),
    dx,
    dz,
    shoulder,
    width: SIDE_ROAD_WIDTH,
    style: 'stub',
  };
  const mouth = planMouth(track, road);
  // Leaving the side road its right-hand side is on the arm's left as seen from the road: -r.
  const back = mouth.start + SIGN_BACK;
  const out = SIDE_ROAD_WIDTH / 2 + SIGN_OUT;
  const sign = {
    x: road.ax + dx * back - mouth.r[0] * out,
    z: road.az + dz * back - mouth.r[1] * out,
    yaw: Math.atan2(dx, dz),
  };
  return { road, mouth, side, mouthS: mouth.gap.from / 2 + mouth.gap.to / 2, sign };
}

/** The dead-end road is this long beyond where it clears the race road, metres. */
export const DEAD_END_LENGTH = 38;

/** The old road straight on at a bend: where the race road turns away, a short road goes on ahead and stops at a barrier. */
export interface DeadEnd {
  readonly road: Arm;
  readonly mouth: Mouth;
  /** The barrier across its far end: a point on the road's axis and the yaw of its front (+z, along the road). */
  readonly barrier: { readonly x: number; readonly z: number; readonly yaw: number };
}

/**
 * The road that would go straight on at the bend that begins at lap `s` (where the race road is
 * still straight), as a 7 m arm that leaves the race road's asphalt where the road curves away and
 * runs on `DEAD_END_LENGTH` metres, then a barrier across it.
 */
export function planDeadEnd(track: Track, s: number, shoulder: number): DeadEnd {
  const c = toWorld(track, s, 0);
  const [dx, dz] = [Math.sin(c.heading), -Math.cos(c.heading)];
  const reach = (length: number): Arm => ({
    ax: c.x,
    az: c.z,
    bx: c.x + dx * length,
    bz: c.z + dz * length,
    dx,
    dz,
    shoulder,
    width: 7,
    style: 'road',
  });
  // Where its edges clear the asphalt does not depend on how long it is.
  const mouth = planMouth(track, reach(200));
  const length = mouth.start + DEAD_END_LENGTH;
  const road = reach(length);
  return {
    road,
    mouth,
    barrier: {
      x: c.x + dx * (length - 1.2),
      z: c.z + dz * (length - 1.2),
      yaw: Math.atan2(dx, dz),
    },
  };
}
