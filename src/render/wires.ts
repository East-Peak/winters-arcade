import { toWorld } from '../track/query';
import type { Track } from '../track/types';
import type { Vec3 } from './meshBuilder';
import { PROP } from './props/propPalette';
import { stringWire, type PropBuilder } from './props/propKit';
import type { TerrainField } from './terrainField';

/** A high-voltage line over the road: its two towers' laps and offsets (the wires are drawn between them). */
export interface PowerCrossing {
  readonly s: number;
  /** Lateral offsets of the towers: the right-hand one (positive) and the left-hand one (a distance, to the left). */
  readonly right: number;
  readonly left: number;
}

/** The lattice tower's crossarms: where a wire hangs below each arm, and how far along the road the arm reaches. */
const ARM_HEIGHTS = [13.8, 19.3, 24.8] as const;
const ARM_REACH = 5.6;
/** How far a wire sags at the middle of a span, metres. */
const SAG = 6;
const SEGMENTS = 8;

/**
 * The wires of a transmission line over the road: six conductors, one from each end of each
 * crossarm of the right-hand tower to the same place on the left-hand tower, sagging between.
 * The towers themselves are props.
 */
export function addPowerWires(
  b: PropBuilder,
  track: Track,
  field: TerrainField,
  crossing: PowerCrossing,
): void {
  const right = toWorld(track, crossing.s, crossing.right);
  const left = toWorld(track, crossing.s, -crossing.left);
  const ground = (p: { x: number; z: number }): number => field.heightAt(p.x, p.z) - 0.05;
  // The arms run along the road: its direction of travel at the crossing.
  const [fx, fz] = [Math.sin(right.heading), -Math.cos(right.heading)];
  for (const y of ARM_HEIGHTS) {
    for (const along of [-ARM_REACH, ARM_REACH]) {
      const end = (p: { x: number; z: number }): Vec3 => [
        p.x + fx * along,
        ground(p) + y,
        p.z + fz * along,
      ];
      stringWire(b, end(right), end(left), SAG, SEGMENTS, PROP.wire, 0.06);
    }
  }
}
