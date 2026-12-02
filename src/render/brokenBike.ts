import { pieces } from '../track/course';
import { sampleAt, toWorld } from '../track/query';
import { type Track } from '../track/types';
import { PALETTE } from './palette';
import {
  blob,
  BODY_GROW,
  headRadii,
  limb,
  personForearm,
  personHand,
  personHead,
  personShoe,
} from './props/person';
import { DEFAULT_STYLE } from './look';
import { LIMB_RADIUS, rigFor, SLEEVE_RADIUS } from './riderRound';
import { type PropBuilder, wheel } from './props/propKit';
import { PROP } from './props/propPalette';
import { shoulderSurface } from './baleRows';
import type { SceneryTable } from './sceneryZones';
import type { TerrainField } from './terrainField';
import { surfaceAt } from './terrainMesh';
import type { Vec3 } from './meshBuilder';

/**
 * The broken bike: a rider stands by the road on the outside of the descent's hardest left bend, a
 * road bike snapped in two at the frame, one half held up in each hand, apart, looking at them. A
 * rider (helmet, glasses, jersey, bib shorts, cycling shoes, dust and a scuffed knee) in the round style
 * of the others; generic, no logos or lettering, and his head is its own part (`riderHead`) so another
 * face can be swapped in. Scenery only: nothing on the road knows he is there.
 */

/** How far down the bend from its sharpest point he stands, metres. */
export const BROKEN_BIKE_FURTHER = 75;
/** He stands this far behind the bale row's rail, metres (1.2 to 1.8): close enough to read, clear of the rider's path. */
export const BROKEN_BIKE_BEHIND_RAIL = 1.5;
/** The rail's posts stand this far past the rules' wall (baleRows' RAIL_OFFSET). */
const RAIL_OFFSET = 0.15;

/** A kit no rider in the race wears: olive, with a cream helmet. */
export const BROKEN_BIKE_KIT = { shirt: 0x7c7a24, cap: 0xece3c4 } as const;
const DUST = 0xb8a27a;
const BIB = 0x232428;
const SHOE = 0xe4e0d4;
const FRAME = 0x2b2d31;
const SCUFF = 0x8c4a3a;
const GLASS = 0x1c2430;

export interface BrokenBikeSpot {
  /** Distance along the lap. */
  readonly s: number;
  /** The sharpest point of the bend (he stands `BROKEN_BIKE_FURTHER` beyond it). */
  readonly bend: number;
  /** Curvature at the bend's sharpest point, 1/m (negative: a left-hand bend). */
  readonly curvature: number;
  /** Metres right of the centre line. */
  readonly lateral: number;
}

/**
 * Where he stands: down the bend from the sharpest left-hand bend of the descent, on the right of the
 * road (the outside of that bend), just past the shoulder. The course says where the descent's sweeps are:
 * a row of hay bales stands on the outside of each, and a row on the right (side 1) is the outside of a
 * left-hand sweep.
 */
export function brokenBikeSpot(track: Track, wall: number): BrokenBikeSpot | null {
  let best: { s: number; curvature: number } | null = null;
  for (const row of pieces(track.course, 'bales')) {
    if (row.side !== 1) continue;
    for (let s = row.from; s <= row.to; s += track.step) {
      const { curvature } = sampleAt(track, s);
      if (curvature < 0 && (best === null || curvature < best.curvature)) best = { s, curvature };
    }
  }
  if (!best) return null;
  const s = best.s + BROKEN_BIKE_FURTHER;
  return {
    s,
    bend: best.s,
    curvature: best.curvature,
    lateral: wall + RAIL_OFFSET + BROKEN_BIKE_BEHIND_RAIL,
  };
}

/** The head, as its own part: the riders' head and a pair of glasses; `at` is its centre. Swappable. */
export function riderHead(b: PropBuilder, at: Vec3, skin: number): void {
  personHead(b, at, skin);
  const [rx, ry, rz] = headRadii(1);
  // Glasses: a dark band across the eyes, a little proud of the face.
  blob(
    b,
    [at[0], at[1] + ry * 0.13, at[2] + rz * 0.6],
    [rx * 1.06, ry * 0.24, rz * 0.5],
    GLASS,
    8,
    2,
  );
}

/** A helmet over the head's top half, with a short peak. */
function helmet(b: PropBuilder, at: Vec3): void {
  const [rx, ry, rz] = headRadii(1);
  blob(
    b,
    [at[0], at[1] + ry * 0.26, at[2] - rz * 0.05],
    [rx * 1.15, ry * 1.0, rz * 1.12],
    BROKEN_BIKE_KIT.cap,
    8,
    3,
    0.1,
  );
  blob(
    b,
    [at[0], at[1] + ry * 0.4, at[2] + rz],
    [rx * 0.8, 0.014, rz * 0.5],
    BROKEN_BIKE_KIT.cap,
    6,
    2,
  );
}

/** A wheel standing in the plane of the road's direction (x), its axle along z (toward the road). */
function roadWheel(b: PropBuilder, c: Vec3, r: number): void {
  b.at(c, Math.PI / 2, () => wheel(b, [0, 0, 0], r, 0.03, 10, PROP.tireBlack, 0x8d9298, 0));
}

/**
 * The rider and the two halves, in local coordinates: facing +z (toward the road), the bike's
 * front half in his left hand (x < 0), the rear half in his right (x > 0).
 */
export function brokenBikeRider(b: PropBuilder): void {
  const skin = rigFor(DEFAULT_STYLE).skin;
  const G = BODY_GROW;
  const L = rigFor(DEFAULT_STYLE).limb * G;
  const R = LIMB_RADIUS;
  const P = (x: number, y: number, z: number): Vec3 => [x * G, y * G, z * G];
  // Legs in bib shorts and socks and shoes, dust on the shins, one scuffed knee.
  for (const x of [-0.11, 0.11]) {
    limb(b, P(x, 0.89, 0), P(x, 0.5, 0.02), R.thigh * L, R.thighKnee * L, BIB);
    limb(b, P(x, 0.5, 0.02), P(x, 0.09, 0.03), R.calf * L, R.ankle * L * 1.3, skin);
    blob(b, P(x, 0.3, 0.05), [0.07, 0.15, 0.07], DUST, 5, 2);
    personShoe(b, P(x, 0.05, 0.1), SHOE);
  }
  blob(b, P(-0.105, 0.52, 0.09), [0.06, 0.06, 0.04], SCUFF, 5, 2);
  // Hips in the bib, chest in the jersey, the head right on the shoulders.
  blob(b, P(0, 0.93, 0), [0.19 * G, 0.1 * G, 0.108 * G], BIB, 6, 2);
  blob(b, P(0, 1.19, 0), [0.24 * G, 0.2 * G, 0.14 * G], BROKEN_BIKE_KIT.shirt, 8, 3);
  const head = P(0, 1.5, 0);
  riderHead(b, head, skin);
  helmet(b, head);
  // Arms out to each side and a little forward, a half in each fist.
  const front: Vec3 = [-0.82, 1.38, 0.16];
  const rear: Vec3 = [0.78, 1.16, 0.16];
  for (const [s, hand] of [
    [-1, front],
    [1, rear],
  ] as const) {
    const shoulder = P(s * 0.24, 1.32, 0.02);
    const elbow: Vec3 = [s * 0.55, (shoulder[1] + hand[1]) / 2 - 0.07, 0.1];
    limb(b, shoulder, elbow, SLEEVE_RADIUS * L, R.upperArm * L, BROKEN_BIKE_KIT.shirt, 5);
    personForearm(b, elbow, hand, skin);
    personHand(b, hand, skin);
  }

  // The front half, held by the bars: bars, stem, head tube, fork, front wheel, the stubs of the top
  // and down tubes running back toward him, their ends jagged.
  const bar = front;
  limb(b, [bar[0], bar[1], bar[2] - 0.2], [bar[0], bar[1], bar[2] + 0.2], 0.012, 0.012, FRAME, 5);
  limb(b, [bar[0], bar[1], bar[2]], [bar[0] + 0.08, bar[1] - 0.04, bar[2]], 0.014, 0.014, FRAME, 5);
  const headBottom: Vec3 = [bar[0] + 0.1, bar[1] - 0.17, bar[2]];
  limb(b, [bar[0] + 0.08, bar[1] - 0.04, bar[2]], headBottom, 0.02, 0.02, FRAME, 5);
  const hub: Vec3 = [bar[0] - 0.08, bar[1] - 0.6, bar[2]];
  limb(b, headBottom, hub, 0.014, 0.012, FRAME, 5);
  roadWheel(b, hub, 0.34);
  // Top tube and down tube stubs, and the jagged ends where the frame broke.
  limb(
    b,
    [bar[0] + 0.1, bar[1] - 0.05, bar[2]],
    [bar[0] + 0.3, bar[1] - 0.08, bar[2]],
    0.017,
    0.017,
    FRAME,
    5,
  );
  limb(b, headBottom, [bar[0] + 0.36, bar[1] - 0.3, bar[2]], 0.02, 0.02, FRAME, 5);
  for (const [x, y] of [
    [bar[0] + 0.3, bar[1] - 0.08],
    [bar[0] + 0.36, bar[1] - 0.3],
  ] as const) {
    b.tri(
      [x, y + 0.025, bar[2] - 0.02],
      [x + 0.045, y + 0.005, bar[2]],
      [x, y - 0.025, bar[2] + 0.02],
      PALETTE.tentWhite,
    );
    b.tri(
      [x, y - 0.025, bar[2] + 0.02],
      [x + 0.03, y - 0.04, bar[2]],
      [x, y + 0.025, bar[2] - 0.02],
      PALETTE.tentWhite,
    );
  }

  // The rear half, held by the saddle: saddle, seat post and tube, the rear triangle, the rear wheel,
  // the chainring and crank, the chain hanging loose, stubs of the top and down tubes toward him.
  const saddle = rear;
  blob(b, [saddle[0], saddle[1] - 0.03, saddle[2]], [0.13, 0.03, 0.04], BIB, 6, 2);
  const bb: Vec3 = [saddle[0] - 0.06, saddle[1] - 0.66, saddle[2]];
  limb(b, [saddle[0], saddle[1] - 0.06, saddle[2]], bb, 0.016, 0.018, FRAME, 5);
  const rearHub: Vec3 = [saddle[0] + 0.4, saddle[1] - 0.62, saddle[2]];
  limb(b, [saddle[0] + 0.01, saddle[1] - 0.08, saddle[2]], rearHub, 0.01, 0.01, FRAME, 5);
  limb(b, bb, rearHub, 0.012, 0.012, FRAME, 5);
  roadWheel(b, rearHub, 0.34);
  // Cranks and chainring on the bracket.
  limb(
    b,
    [bb[0], bb[1] + 0.09, bb[2] + 0.03],
    [bb[0], bb[1] - 0.09, bb[2] + 0.03],
    0.012,
    0.012,
    FRAME,
    5,
  );
  b.at([bb[0], bb[1], bb[2] + 0.05], Math.PI / 2, () =>
    wheel(b, [0, 0, 0], 0.09, 0.012, 8, FRAME, 0x8d9298, 0),
  );
  // The chain hangs from the ring in a few loose links.
  for (let k = 0; k < 4; k++) {
    limb(
      b,
      [bb[0] - 0.02 - k * 0.012, bb[1] - 0.08 - k * 0.07, bb[2] + 0.06],
      [bb[0] - 0.03 - k * 0.012, bb[1] - 0.14 - k * 0.07, bb[2] + 0.06],
      0.008,
      0.008,
      0x6a6f73,
      4,
    );
  }
  limb(
    b,
    [saddle[0] - 0.03, saddle[1] - 0.1, saddle[2]],
    [saddle[0] - 0.24, saddle[1] - 0.14, saddle[2]],
    0.017,
    0.017,
    FRAME,
    5,
  );
  limb(b, bb, [bb[0] - 0.22, bb[1] + 0.16, bb[2]], 0.02, 0.02, FRAME, 5);
  for (const [x, y] of [
    [saddle[0] - 0.24, saddle[1] - 0.14],
    [bb[0] - 0.22, bb[1] + 0.16],
  ] as const) {
    b.tri(
      [x, y + 0.025, saddle[2] - 0.02],
      [x - 0.045, y + 0.005, saddle[2]],
      [x, y - 0.025, saddle[2] + 0.02],
      PALETTE.tentWhite,
    );
    b.tri(
      [x, y - 0.025, saddle[2] + 0.02],
      [x - 0.03, y - 0.04, saddle[2]],
      [x, y + 0.025, saddle[2] - 0.02],
      PALETTE.tentWhite,
    );
  }
}

/**
 * Draws him where the bend says, standing on the drawn ground, facing the road, into the tile of his
 * feet. Returns whether there was a bend to stand at.
 */
export function addBrokenBike(
  tileOf: (x: number, z: number) => PropBuilder,
  track: Track,
  field: TerrainField,
  table: SceneryTable,
  wall: number,
): boolean {
  const spot = brokenBikeSpot(track, wall);
  if (!spot) return false;
  const p = toWorld(track, spot.s, spot.lateral);
  const tile = tileOf(p.x, p.z);
  // Facing up the road toward the oncoming riders (local +z against the direction of travel): his halves
  // are held out across the road, their wheels turned to face the camera that comes up behind.
  const y = Math.max(
    surfaceAt(field, p.x, p.z),
    shoulderSurface(table, track, spot.s, spot.lateral),
  );
  tile.at([p.x, y, p.z], -p.heading, () => brokenBikeRider(tile));
  return true;
}
