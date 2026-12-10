import { LIFE, rigFor } from '../riderRound';
import { DEFAULT_STYLE } from '../look';
import type { Vec3 } from '../meshBuilder';
import {
  HEIGHTS,
  PERSON_POSES,
  PERSON_SCALE,
  personFigure,
  physiqueOf,
  type PersonPose,
} from '../personBody';
import { cheering, reaching } from './motionKit';
import { BARRIER } from './streetKit';
import { type PropBuilder, shadeOf } from './propKit';

/*
 * The one roadside person: spectators, feed-zone handlers, the crowd at the start, the finish and the
 * KOM. Not a second model: the riders' own body (riderRound.ts) standing up, assembled in
 * personBody.ts and drawn in the riders' own material. This file puts one into a prop builder, and
 * keeps the small shared bits (the bottle, the tapered limb the furniture is built from).
 */

export { PERSON_POSES, type PersonPose };

/** The top of a crowd barrier's rail, metres: where a leaning person's forearms rest. */
export const CROWD_BARRIER_TOP = BARRIER.height * PERSON_SCALE;

/** A tapered limb: a six-sided prism from `a` (radius `ra`) to `b2` (radius `rb`), flat shaded. */
export function limb(
  b: PropBuilder,
  a: Vec3,
  to: Vec3,
  ra: number,
  rb: number,
  color: number,
  sides = 6,
): void {
  const axis: Vec3 = [to[0] - a[0], to[1] - a[1], to[2] - a[2]];
  const len = Math.hypot(...axis) || 1;
  const u: Vec3 = [axis[0] / len, axis[1] / len, axis[2] / len];
  // Two directions across the axis.
  const seed: Vec3 = Math.abs(u[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const cross = (p: Vec3, q: Vec3): Vec3 => [
    p[1] * q[2] - p[2] * q[1],
    p[2] * q[0] - p[0] * q[2],
    p[0] * q[1] - p[1] * q[0],
  ];
  const s1v = cross(u, seed);
  const sl = Math.hypot(...s1v) || 1;
  const s1: Vec3 = [s1v[0] / sl, s1v[1] / sl, s1v[2] / sl];
  const s2 = cross(u, s1);
  const around = (end: Vec3, r: number, k: number): Vec3 => {
    const t = (k / sides) * Math.PI * 2;
    return [
      end[0] + (s1[0] * Math.cos(t) + s2[0] * Math.sin(t)) * r,
      end[1] + (s1[1] * Math.cos(t) + s2[1] * Math.sin(t)) * r,
      end[2] + (s1[2] * Math.cos(t) + s2[2] * Math.sin(t)) * r,
    ];
  };
  for (let k = 0; k < sides; k++) {
    const j = (k + 1) % sides;
    const [p0, p1, p2, p3] = [
      around(a, ra, k),
      around(a, ra, j),
      around(to, rb, j),
      around(to, rb, k),
    ];
    const mid = (k + 0.5) / sides;
    const t = mid * Math.PI * 2;
    const n: Vec3 = [
      s1[0] * Math.cos(t) + s2[0] * Math.sin(t),
      s1[1] * Math.cos(t) + s2[1] * Math.sin(t),
      s1[2] * Math.cos(t) + s2[2] * Math.sin(t),
    ];
    const face = cross(
      [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]],
      [p3[0] - p0[0], p3[1] - p0[1], p3[2] - p0[2]],
    );
    const flip = face[0] * n[0] + face[1] * n[1] + face[2] * n[2] < 0;
    const shade = shadeOf(n);
    if (flip) {
      b.tri(p0, p3, p2, color, shade);
      b.tri(p0, p2, p1, color, shade);
    } else {
      b.tri(p0, p1, p2, color, shade);
      b.tri(p0, p2, p3, color, shade);
    }
  }
}

/** Bottle colors: a plain team-neutral set, bright. */
export const BOTTLE_COLORS = [0xe8e4d6, 0x2f8fd8, 0xe0a812] as const;
const BOTTLE_CAP = 0x2a2d30;

/**
 * A cycling bottle standing on `base`: a body, a shoulder and a cap, 20 triangles. 18 cm tall, 6.6 cm across.
 */
export function bottle(b: PropBuilder, base: Vec3, color: number): void {
  const at = (y: number): Vec3 => [base[0], base[1] + y, base[2]];
  limb(b, at(0), at(0.12), 0.034, 0.034, color, 5);
  limb(b, at(0.12), at(0.18), 0.034, 0.015, BOTTLE_CAP, 5);
}

export interface PersonOptions {
  /** Preserve the original cast when contact fitting adjusts a placement. */
  readonly seed?: number;
  readonly lowDetail?: boolean;
  /** A bottle in the near hand, as an index of BOTTLE_COLORS (the `offering` pose; one is given if absent). */
  readonly bottle?: number;
  /** What the person does as a rider comes up: cheer (arms up and bounce) or reach (the offering arm out). */
  readonly reacts?: 'cheer' | 'reach';
}

/** A seed from a place on the ground: the same spot gives the same person on every load. */
export function placeSeed(x: number, z: number): number {
  return (Math.round(x * 4) * 73856093) ^ (Math.round(z * 4) * 19349663);
}

/**
 * A person facing +z in a pose and one of the six shirt looks, as a figure in the rider's own body. His
 * build, leg length and height come from where he stands, so a crowd is people, not copies.
 */
export function person(
  b: PropBuilder,
  pose: PersonPose,
  shirt: number,
  options: PersonOptions = {},
): void {
  const top = CROWD_BARRIER_TOP / PERSON_SCALE;
  const bottle = options.bottle ?? shirt;
  const { x, z } = b.place;
  const { physique, height } = physiqueOf(options.seed ?? placeSeed(x, z));
  // Only a man whose hands go to a fixed spot (the barrier) needs a figure of his own height; the rest
  // share one and are simply placed taller or shorter.
  const own = pose === 'leaning' ? height : 1;
  b.tag = 'people';
  b.placeFigure(
    () =>
      options.lowDetail
        ? personFigure(pose, shirt, bottle, top, true, physique, own).geometry
        : options.reacts === 'cheer'
          ? cheering(pose, shirt, bottle, top, physique, own)
          : options.reacts === 'reach'
            ? reaching(shirt, bottle, top, physique)
            : personFigure(pose, shirt, bottle, top, false, physique, own).geometry,
    PERSON_SCALE * height,
    () => personFigure(pose, shirt, bottle, top, true, physique, own).geometry,
  );
}

/**
 * How far the offering arm and its bottle reach ahead of the person's middle, metres: the handler
 * faces the road, so this is how far out toward the lane the bottle hand goes.
 */
export function offeringReach(shirt: number): number {
  const { geometry } = personFigure('offering', shirt);
  geometry.computeBoundingBox();
  const hand = LIFE.hand * rigFor(DEFAULT_STYLE).hand;
  // The tallest a handler is drawn reaches furthest.
  return Math.max(-geometry.boundingBox!.min.z, hand) * PERSON_SCALE * HEIGHTS[HEIGHTS.length - 1]!;
}

/** How far ahead of a leaning person's middle the barrier is (his hands are on it), metres. */
export function leanGap(shirt: number): number {
  const { joints } = personFigure('leaning', shirt, 0, CROWD_BARRIER_TOP / PERSON_SCALE);
  return -joints.hands[0].z * PERSON_SCALE;
}

export type { Vec3 };
