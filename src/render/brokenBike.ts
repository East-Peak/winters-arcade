import { pieces } from '../track/course';
import { sampleAt, toWorld } from '../track/query';
import { type Track } from '../track/types';
import { MeshBuilder, type Vec3 } from './meshBuilder';
import { PALETTE } from './palette';
import type { TerrainField } from './terrainField';

/**
 * The broken bike: a rider stands by the road on the outside of the descent's hardest left bend,
 * a bike snapped in two, one half in each hand, looking at them. Scenery only: nothing on the road
 * knows he is there, so no race is touched. No name, no sign.
 */

/** Metres right of the centre line he stands: well off the rideable shoulder (4.6) and the bales (5). */
export const BROKEN_BIKE_LATERAL = 7.6;

/** A kit no rider in the race wears: olive, with a cream cap. */
export const BROKEN_BIKE_KIT = { shirt: 0x7c7a24, cap: 0xece3c4 } as const;

export interface BrokenBikeSpot {
  /** Distance along the lap. */
  readonly s: number;
  /** Curvature there, 1/m (negative: a left-hand bend). */
  readonly curvature: number;
  /** Metres right of the centre line. */
  readonly lateral: number;
}

/**
 * Where he stands: the sharpest left-hand bend of the descent, on the right of the road, the
 * outside of that bend. The course says where the descent's sweeps are: a row of hay bales stands
 * on the outside of each, and a row on the right (side 1) is the outside of a left-hand sweep.
 */
export function brokenBikeSpot(track: Track): BrokenBikeSpot | null {
  let best: BrokenBikeSpot | null = null;
  for (const row of pieces(track.course, 'bales')) {
    if (row.side !== 1) continue;
    for (let s = row.from; s <= row.to; s += track.step) {
      const { curvature } = sampleAt(track, s);
      if (curvature < 0 && (best === null || curvature < best.curvature)) {
        best = { s, curvature, lateral: BROKEN_BIKE_LATERAL };
      }
    }
  }
  return best;
}

/** A flat disc standing in the vertical plane that holds the road's direction, both faces drawn. */
function wheelDisc(
  b: MeshBuilder,
  at: (x: number, y: number, z: number) => Vec3,
  x: number,
  y: number,
  z: number,
  r: number,
): void {
  const sides = 8;
  const rim = (i: number): Vec3 => {
    const a = (i / sides) * Math.PI * 2;
    return at(x, y + Math.cos(a) * r, z + Math.sin(a) * r);
  };
  const hub = at(x, y, z);
  for (let i = 0; i < sides; i++) {
    b.tri(hub, rim(i), rim(i + 1), PALETTE.tire).tri(hub, rim(i + 1), rim(i), PALETTE.tire);
  }
}

/** Adds the figure and the two halves to `b`. Returns whether there was a bend to stand at. */
export function addBrokenBike(b: MeshBuilder, track: Track, field: TerrainField): boolean {
  const spot = brokenBikeSpot(track);
  if (!spot) return false;
  const p = toWorld(track, spot.s, spot.lateral);
  const y0 = field.heightAt(p.x, p.z);
  const yaw = -p.heading;
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  // The figure's own frame: x across the road (right), y up, z back along the road.
  const at = (x: number, y: number, z: number): Vec3 => [
    p.x + x * cos + z * sin,
    y0 + y,
    p.z - x * sin + z * cos,
  ];
  const box = (x: number, y: number, z: number, size: Vec3, color: number, taper = 1): void => {
    b.box(at(x, y, z), size, color, yaw, taper);
  };

  // The rider, as the bystanders are built, in his own kit: legs, shirt, head, a cap.
  box(0, 0.45, 0, [0.42, 0.9, 0.32], PALETTE.bike);
  box(0, 1.25, 0, [0.52, 0.75, 0.36], BROKEN_BIKE_KIT.shirt, 0.85);
  box(0, 1.85, 0, [0.36, 0.38, 0.36], PALETTE.skin);
  box(0, 2.1, 0, [0.4, 0.1, 0.4], BROKEN_BIKE_KIT.cap);
  // Both arms out and a little forward, holding a half each.
  for (const side of [-1, 1] as const) {
    box(side * 0.55, 1.35, -0.1, [0.62, 0.14, 0.14], PALETTE.skin);
    const hand = side * 0.95;
    // The half: a wheel, a stub of frame, and the jagged end where it broke (frame colour, bright).
    wheelDisc(b, at, hand, 1.0, -0.1 + side * 0.15, 0.34);
    box(hand, 1.4, -0.1, [0.07, 0.07, 0.5], PALETTE.bike);
    box(hand, 1.18, 0.1, [0.07, 0.45, 0.07], PALETTE.bike);
    box(hand, 1.62, -0.35, [0.09, 0.16, 0.09], PALETTE.tentWhite);
  }
  return true;
}
