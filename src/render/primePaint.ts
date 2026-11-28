import type { RoadPoint } from './padPaint';

/**
 * A prime's line as road paint: one band across the whole tarmac, centered on the line the rule
 * reads (the first rider whose position passes `at` wins). Pure data; `roadMesh` turns it into
 * paint, so a prime is drawn from the course piece and nowhere else.
 */
export const PRIME_LINE = {
  /** Metres of road the band covers either side of the yellow line: the whole tarmac. */
  halfRoad: 3.5,
  /** How deep the band is, along the road. */
  depth: 4,
} as const;

/** The band's four corners, in the order `roadMesh` quads are wound (face up). */
export function primeLine(prime: {
  readonly at: number;
}): readonly [RoadPoint, RoadPoint, RoadPoint, RoadPoint] {
  const back = prime.at - PRIME_LINE.depth / 2;
  const front = prime.at + PRIME_LINE.depth / 2;
  const left = -PRIME_LINE.halfRoad;
  const right = PRIME_LINE.halfRoad;
  return [
    { s: back, d: left },
    { s: back, d: right },
    { s: front, d: right },
    { s: front, d: left },
  ];
}
