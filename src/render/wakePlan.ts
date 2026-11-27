import { TUNING, type Shelter } from '../sim';

/**
 * The draft arrows behind a rider, as a plan: where each chevron sits and how wide it is, in
 * the rider's own frame (x to the right, z metres BEHIND the rider casting the shelter). They are
 * placed with the shelter the rules use: the chevrons trail downwind along the swung line, shrink
 * with the box's width, and reach further into a headwind and less far with a tailwind.
 */
export interface Chevron {
  /** Metres behind the rider. */
  readonly z: number;
  /** Metres to the right of the rider's line at that depth (the centre of the shelter). */
  readonly x: number;
  /** Half the chevron's width. */
  readonly half: number;
  /** How thick its arms are, front to back. */
  readonly thick: number;
  /** 0 to 1: brightest nearest the rider. */
  readonly glow: number;
}

export const CHEVRONS = 5;
/** From the depth of the first chevron (the shelter's near edge) to the last, in a calm. */
const NEAR = TUNING.draft.minGap;
const REACH = 5.6;
const HALF_NEAR = 0.8;
const HALF_FAR = 0.38;
const THICK_NEAR = 0.5;
const THICK_FAR = 0.3;

export function wakePlan(shelter: Shelter): Chevron[] {
  // The width of the box narrows as it swings; the chevrons follow so their wings stay inside it.
  const narrow = 1 - TUNING.wind.narrowAtFullShear * Math.abs(shelter.shear);
  return Array.from({ length: CHEVRONS }, (_, i) => {
    const t = i / (CHEVRONS - 1);
    const z = NEAR + t * REACH * shelter.length;
    return {
      z,
      x: shelter.shear * z,
      half: (HALF_NEAR - t * (HALF_NEAR - HALF_FAR)) * narrow,
      thick: THICK_NEAR - t * (THICK_NEAR - THICK_FAR),
      glow: 1 - t * 0.8,
    };
  });
}

/**
 * The triangles of the strip for a shelter: per chevron, two arms meeting at a point that leads
 * toward the rider casting the shelter, six corners an arm, as x y z. Colours come from `wakeGlow`.
 */
export function wakeVertices(shelter: Shelter): number[] {
  const out: number[] = [];
  // Every corner is sheared by its OWN depth: x = across + shear x z, so the whole triangle leans
  // along the shelter's line, not just the chevron's centre.
  const corner = (across: number, z: number): [number, number, number] => [
    across + shelter.shear * z,
    0,
    z,
  ];
  for (const c of wakePlan(shelter)) {
    const sweep = c.half * 0.7;
    for (const side of [-1, 1] as const) {
      const tip = corner(0, c.z - sweep);
      const tipBack = corner(0, c.z - sweep + c.thick);
      const wing = corner(side * c.half, c.z);
      const wingBack = corner(side * c.half, c.z + c.thick);
      for (const p of [tip, wing, wingBack, tip, wingBack, tipBack]) out.push(p[0], p[1], p[2]);
    }
  }
  return out;
}

/** The brightness of each corner `wakeVertices` makes, three to a corner (r, g, b). */
export function wakeGlow(): number[] {
  const out: number[] = [];
  // Glow depends only on the chevron's place in the row, not on the shelter.
  for (let i = 0; i < CHEVRONS; i++) {
    const glow = 1 - (i / (CHEVRONS - 1)) * 0.8;
    for (let corner = 0; corner < 12; corner++) out.push(glow, glow, glow);
  }
  return out;
}
