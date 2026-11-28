/**
 * A launch pad as road paint: chevrons across the lane, points forward, repeated down the pad.
 * Pure data (road positions); `roadMesh` turns each quad into paint. The course says where a pad
 * is, this says how it is drawn, so a longer pad draws more chevrons and nothing else changes.
 */

/** A point on the road: metres along it, and metres right of the yellow line. */
export interface RoadPoint {
  readonly s: number;
  readonly d: number;
}

/** One arm of a chevron: four corners, front edge first, wound so the paint faces up. */
export type Arm = readonly [RoadPoint, RoadPoint, RoadPoint, RoadPoint];

/** The lane the riders ride: right of the double yellow, inside the white edge line. */
export const LANE = { from: 0.45, to: 3.05 } as const;
/** How far an arm trails back from the apex along the road, and how thick the stripe is. */
export const ARM_TRAIL = 2.2;
export const STRIPE = 2;
/** Road distance from one apex to the next. */
export const PITCH = 5.5;

/** Every arm of every chevron on a pad, in road order. Nothing is drawn outside `from`..`to`. */
export function padArms(pad: { readonly from: number; readonly to: number }): Arm[] {
  const mid = (LANE.from + LANE.to) / 2;
  const arms: Arm[] = [];
  for (let apex = pad.from + ARM_TRAIL + STRIPE; apex <= pad.to; apex += PITCH) {
    const front = { s: apex, d: mid };
    const back = { s: apex - STRIPE, d: mid };
    for (const edge of [LANE.from, LANE.to]) {
      const tailBack = { s: apex - ARM_TRAIL - STRIPE, d: edge };
      const tailFront = { s: apex - ARM_TRAIL, d: edge };
      // The arm to the right of the apex winds one way, the arm to the left the other.
      arms.push(
        edge > mid ? [front, back, tailBack, tailFront] : [front, tailFront, tailBack, back],
      );
    }
  }
  return arms;
}
