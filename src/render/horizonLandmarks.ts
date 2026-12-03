import type { MeshBuilder, Vec3 } from './meshBuilder';
import { hash2 } from './noise';
import { PALETTE } from './palette';

/*
 * Landmarks for the skyline where it is bare, drawn into the backdrop (past the fog, before the nearest ridge): a
 * grain elevator, four farm clusters on the flat, and a ridge-line of oaks along the crest of the nearest ridge. They
 * are in the backdrop's own frame (it follows the camera), so they hold their bearing as the road turns.
 */

/** Metres from the camera: past the fog (560 m) and before the nearest ridge (700 m). */
export const HORIZON_RADIUS = 684;
/** The base of what stands on the flat: a little below the eye. */
const GROUND = -6;
export const ELEVATOR_HEIGHT = 64;

export interface HorizonSpot {
  readonly kind: 'elevator' | 'tower' | 'farm' | 'oak';
  /** Compass bearing, radians (0 north, clockwise). */
  readonly bearing: number;
}

const deg = (d: number): number => (d * Math.PI) / 180;

/** What stands where: the elevator to the north-east, farms round the flat, oaks along the west ridge. */
export const HORIZON: readonly HorizonSpot[] = [
  { kind: 'elevator', bearing: deg(62) },
  { kind: 'elevator', bearing: deg(262) },
  { kind: 'tower', bearing: deg(165) },
  { kind: 'tower', bearing: deg(318) },
  { kind: 'farm', bearing: deg(24) },
  { kind: 'farm', bearing: deg(128) },
  { kind: 'farm', bearing: deg(205) },
  { kind: 'farm', bearing: deg(336) },
  ...Array.from({ length: 16 }, (_, i): HorizonSpot => ({
    kind: 'oak',
    bearing: deg(212 + i * 6.5 + hash2(i, 3, 71) * 3),
  })),
];

const haze = (color: number): number => {
  const ch = (c: number, s: number): number => (c >> s) & 255;
  const mix = (s: number): number => Math.round(ch(PALETTE.fog, s) * 0.14 + ch(color, s) * 0.86);
  return (mix(16) << 16) | (mix(8) << 8) | mix(0);
};

const CONCRETE = haze(0xe6dfce);
const ROOF = haze(0x7a3f2c);
const WHITE = haze(0xfaf5e8);
const BARN = haze(0x9c4a38);
const LEAF = haze(0x45602f);
const OAK = haze(0x3e5a2e);

/** A point `across` metres to the right of, and `up` above, the spot at `bearing` on the ring of radius `radius`. */
const at = (bearing: number, radius: number, across: number, up: number): Vec3 => [
  radius * Math.sin(bearing) + across * Math.cos(bearing),
  up,
  -radius * Math.cos(bearing) + across * Math.sin(bearing),
];

/** The grain elevator: a tall headhouse, a row of four silos, a low annex, a roof peak. Big, pale, high contrast. */
function elevator(b: MeshBuilder, bearing: number): void {
  const R = HORIZON_RADIUS;
  b.box(at(bearing, R, 0, GROUND + ELEVATOR_HEIGHT / 2), [10, ELEVATOR_HEIGHT, 10], WHITE, bearing);
  b.cone(at(bearing, R, 0, GROUND + ELEVATOR_HEIGHT), 7, 0, 9, 4, ROOF, bearing + Math.PI / 4);
  for (const x of [-22, -12, 12, 22]) {
    b.cone(at(bearing, R, x, GROUND), 5, 5, 38, 6, CONCRETE);
    b.cone(at(bearing, R, x, GROUND + 38), 5, 0, 4, 6, WHITE);
  }
  b.box(at(bearing, R, 0, GROUND + 7), [40, 14, 13], CONCRETE, bearing);
}

/** A water tower: four thin legs, a round tank with a conical roof, 36 m. */
function tower(b: MeshBuilder, bearing: number): void {
  const R = HORIZON_RADIUS;
  for (const [x, z] of [
    [-4, -4],
    [4, -4],
    [-4, 4],
    [4, 4],
  ] as const) {
    const [lx, , lz] = at(bearing, R, x, 0);
    b.box(
      [lx + z * Math.sin(bearing), GROUND + 11, lz - z * Math.cos(bearing)],
      [1.1, 22, 1.1],
      CONCRETE,
      bearing,
    );
  }
  b.cone(at(bearing, R, 0, GROUND + 22), 8, 8, 10, 10, WHITE);
  b.cone(at(bearing, R, 0, GROUND + 32), 8.4, 0, 5, 10, ROOF);
}

/** A farm cluster: a house, a barn and a few trees, small against the sky. */
function farm(b: MeshBuilder, bearing: number, seed: number): void {
  const R = HORIZON_RADIUS;
  b.box(at(bearing, R, -9, GROUND + 3), [10, 6, 8], WHITE, bearing);
  b.cone(at(bearing, R, -9, GROUND + 6), 8, 0, 4, 4, ROOF, bearing + Math.PI / 4);
  b.box(at(bearing, R, 8, GROUND + 4.5), [16, 9, 12], BARN, bearing);
  b.cone(at(bearing, R, 8, GROUND + 9), 11, 0, 5.5, 4, ROOF, bearing + Math.PI / 4);
  for (let k = 0; k < 3; k++) {
    const across = -20 + k * 24 + (hash2(k, seed, 72) - 0.5) * 8;
    b.cone(at(bearing, R, across, GROUND), 5, 3, 9, 5, LEAF);
  }
}

/** One oak on the crest: a squat dark canopy. */
function oak(b: MeshBuilder, bearing: number, crestY: number, radius: number, size: number): void {
  b.cone(at(bearing, radius, 0, crestY - 1), size * 0.55, size * 0.32, size, 5, OAK, bearing);
}

/**
 * The landmarks in `b`: `crest(bearing)` is the height of the nearest ridge along a bearing and `ridgeRadius` its
 * distance, so the oaks stand along its line.
 */
export function addHorizonLandmarks(
  b: MeshBuilder,
  crest: (bearing: number) => number,
  ridgeRadius: number,
): void {
  HORIZON.forEach((spot, i) => {
    if (spot.kind === 'elevator') elevator(b, spot.bearing);
    else if (spot.kind === 'tower') tower(b, spot.bearing);
    else if (spot.kind === 'farm') farm(b, spot.bearing, i);
    else oak(b, spot.bearing, crest(spot.bearing), ridgeRadius - 4, 6 + hash2(i, 4, 73) * 4);
  });
}
