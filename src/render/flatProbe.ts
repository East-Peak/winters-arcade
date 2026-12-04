import type { ProbeItem } from './personLod';
import type { Placement } from './roadside';

/*
 * What the pop-out probe follows among the flat things of the roadside (they have one model, drawn with their tile):
 * the placements of these props, by kind, how tall each is and how wide. A flat thing can only disappear (its tile
 * culled while it is in view); the smooth figures are followed through their crowds (`probeItems`).
 */

interface Size {
  readonly kind: string;
  readonly height: number;
  readonly width: number;
}

const sign: Size = { kind: 'signs', height: 2.6, width: 1 };
const post: Size = { kind: 'posts', height: 1.1, width: 0.3 };
const ranch: Size = { kind: 'ranch', height: 1.6, width: 3.6 };

/** The props followed, by id: a prefix match for the variants (`curveAdvisory:left`). */
export const FLAT_PROBED: Readonly<Record<string, Size>> = {
  stopSign: sign,
  chevronBoard: sign,
  'diamondSign:arrowLeft': sign,
  'diamondSign:arrowRight': sign,
  'diamondSign:curveLeft': sign,
  'diamondSign:curveRight': sign,
  'diamondSign:narrowBridge': sign,
  'curveAdvisory:left': sign,
  'curveAdvisory:right': sign,
  cattleCrossing: sign,
  countyShield: sign,
  highwaySign: { kind: 'signs', height: 3.9, width: 3.6 },
  mileMarker: post,
  paddlePost: post,
  pipeGate: ranch,
  waterTrough: { kind: 'ranch', height: 0.6, width: 2.5 },
  stockTank: { kind: 'ranch', height: 0.9, width: 3.1 },
  cattleGuard: { kind: 'ranch', height: 0.2, width: 2.9 },
  fruitStand: { kind: 'stand', height: 2.7, width: 4.2 },
  produceStand: { kind: 'stand', height: 2.7, width: 4.2 },
  hayBarn: { kind: 'barns', height: 6.1, width: 12 },
  radioMast: { kind: 'mast', height: 58, width: 5 },
  waterTower: { kind: 'tower', height: 23, width: 9 },
  'boulderCluster:0': { kind: 'boulders', height: 2.3, width: 7 },
  'boulderCluster:1': { kind: 'boulders', height: 2.3, width: 7 },
  'boulderCluster:2': { kind: 'boulders', height: 2.3, width: 8 },
};

/** The probe items of the flat props among `placements`, each with a stable id from its kind and place. */
export function flatProbeItems(placements: readonly Placement[]): ProbeItem[] {
  const out: ProbeItem[] = [];
  for (const p of placements) {
    const size = FLAT_PROBED[p.prop];
    if (!size) continue;
    out.push({
      id: `${size.kind}@${Math.round(p.x * 2) / 2},${Math.round(p.z * 2) / 2}`,
      kind: size.kind,
      x: p.x,
      y: p.y,
      z: p.z,
      width: size.width,
      height: size.height,
    });
  }
  return out;
}
