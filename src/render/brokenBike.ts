import { pieces } from '../track/course';
import { sampleAt, toWorld } from '../track/query';
import { type Track } from '../track/types';
import { ACTOR_SCALE } from './actors';
import { PALETTE } from './palette';
import { limb } from './props/person';
import {
  buildFigure,
  PERSON_SCALE,
  POSES,
  lookOf,
  type FigureSpec,
  type Physique,
} from './personBody';
import { friendHead } from './friendHead';
import { photoHeadGeometry, photoHeadHang } from './photoHead';
import { Matrix4 } from 'three';
import { Lump, type Ring } from './lump';
import { HEAD_SKIN } from './headAtlas.generated';
import { BODY } from './personParts';
import { DEFAULT_STYLE } from './look';
import { BIKE, bolder, helmetLump, rigFor, ROUND_SCALE, shade, TUBE_RADIUS } from './riderRound';
import { PropBuilder } from './props/propKit';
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
/**
 * Whose head he has. 'friend' is a caricature of a particular person and ships only once Stuart
 * confirms the person agreed; otherwise set back to 'generic' (the rider's own head and helmet).
 */
export type BrokenBikeHead = 'generic' | 'friend' | 'photo';
/** 'photo': the friend's photo head, his photographs painted on a real 3D head (photoHead.ts). */
export const BROKEN_BIKE_HEAD: BrokenBikeHead = 'photo';
/** With the friend's head the helmet lies this far from his feet, metres, on the side away from the road. */
export const HELMET_FROM_FEET = 0.5;

/** The gap between the rail and the nearest thing he holds (the front half of his bike), metres. */
export const BROKEN_BIKE_CLEARANCE = 0.3;
let reach: number | null = null;
/** How far his bike half reaches toward the road from his middle, metres (measured from what is drawn). */
export function brokenBikeReach(): number {
  if (reach === null) {
    const scratch = new PropBuilder();
    brokenBikeRider(scratch);
    const geometry = scratch.build();
    geometry.computeBoundingBox();
    reach = -geometry.boundingBox!.min.x;
  }
  return reach;
}
/** He stands this far behind the bale row's rail: his reach and a clearance, so nothing he holds is over it. */
export const brokenBikeBehindRail = (): number => brokenBikeReach() + BROKEN_BIKE_CLEARANCE;
/** The rail's posts stand this far past the rules' wall (baleRows' RAIL_OFFSET). */
const RAIL_OFFSET = 0.15;

/** A kit no rider in the race wears: olive, with a cream helmet. */
export const BROKEN_BIKE_KIT = { shirt: 0x7c7a24, cap: 0xece3c4 } as const;
const BIB = 0x232428;
const SHOE = 0xe4e0d4;
const FRAME = 0x2b2d31;
const SCUFF = 0x8c4a3a;
/** His build: a bobblehead's sturdy little body, so the big head reads as meant. */
const RIDER_BUILD: Physique = {
  name: 'bobble',
  across: 1.05,
  deep: 1.06,
  limbs: 1.06,
  shoulders: 1.06,
  legs: 0.93,
};
/** The pale inside of the broken metal. */
const SPLINTER = 0xc9d3da;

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
    lateral: wall + RAIL_OFFSET + brokenBikeBehindRail(),
  };
}

const sub3 = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross3 = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const norm3 = (a: Vec3): Vec3 => {
  const n = Math.hypot(...a) || 1;
  return [a[0] / n, a[1] / n, a[2] / n];
};

/** The rider's bike at the dial, as it is drawn on the road: the bike group's scale, grown with the figure. */
const RIG = rigFor(DEFAULT_STYLE);
/** The riders' world scale without the figure's own grow, for the held bike's hand spots. */
const WORLD_SCALE = ACTOR_SCALE * ROUND_SCALE;
export const HALF_SCALE = RIG.bike * PERSON_SCALE;
/** A tube of the rider's frame, as drawn here: its radius times the dial's tube thickness. */
export const halfTube = (r: number): number => r * RIG.tube * HALF_SCALE;

const SPOKE = 0x7d818c;
/** How far down a top or down tube the break leaves a stub, metres of bike. */
const STUB = 0.3;

export interface HalfHold {
  /** The hand's centre. */
  readonly hand: Vec3;
  /** The stub the hand holds: its two ends (the frame tube's axis). */
  readonly tube: readonly [Vec3, Vec3];
  /** The wheel's centre (its axle runs along z). */
  readonly wheel: Vec3;
}

/**
 * The two halves of his bike, in the rider's own dimensions (wheel radius, rim depth, tire and tube
 * thickness at the default dial): each built in the bike's space, turned to lie along the road
 * (his x) and moved so the hand is on the top tube's stub. `front` is held up in the left hand and
 * `rear` in the right. Returns where each hand is and the tube it holds.
 */
export function bikeHalves(
  b: PropBuilder | null,
  lite = false,
): { front: HalfHold; rear: HalfHold } {
  const sc = HALF_SCALE;
  const T = TUBE_RADIUS;
  const tube = RIG.tube;
  const bike = BIKE;
  const v = (p: readonly number[], x = 0): Vec3 => [x, p[0]!, p[1]!];
  const lerp3 = (a: Vec3, c: Vec3, t: number): Vec3 => [
    a[0] + (c[0] - a[0]) * t,
    a[1] + (c[1] - a[1]) * t,
    a[2] + (c[2] - a[2]) * t,
  ];
  const along = (from: Vec3, to: Vec3, dist: number): Vec3 => {
    const d = norm3(sub3(to, from));
    return [from[0] + d[0] * dist, from[1] + d[1] * dist, from[2] + d[2] * dist];
  };
  const make = (hold: Vec3, hand: Vec3, half: 'front' | 'rear'): HalfHold => {
    // Bike space (x right, y up, forward -z) to his (x along the road, forward toward -x).
    const turn = (p: Vec3): Vec3 => [
      hand[0] + (p[2] - hold[2]) * sc,
      hand[1] + (p[1] - hold[1]) * sc,
      hand[2] - (p[0] - hold[0]) * sc,
    ];
    const rod = (p: Vec3, q: Vec3, r: number, sides = 5): void => {
      if (b) limb(b, turn(p), turn(q), halfTube(r), halfTube(r), FRAME, sides);
    };
    const wheelAt = (axle: readonly number[]): void => {
      if (!b) return;
      const c = turn(v(axle));
      const fat = RIG.tire;
      const R = bike.wheelRadius * sc;
      const rimOuter = (bike.wheelRadius - bike.tireDepth * fat) * sc;
      const rimInner = rimOuter - bike.rimDepth * sc;
      const w = 0.0125 * fat * sc;
      const sections: [number, number, number][] = lite
        ? [
            [-0.011 * sc, rimInner, bike.rimColor],
            [-w, R - 0.004 * sc, PALETTE.tire],
            [w, R - 0.004 * sc, PALETTE.tire],
            [0.011 * sc, rimInner, bike.rimColor],
          ]
        : [
            [-0.011 * sc, rimInner, bike.rimColor],
            [-0.012 * sc, rimOuter, bike.rimColor],
            [-w, R - 0.004 * sc, PALETTE.tire],
            [w, R - 0.004 * sc, PALETTE.tire],
            [0.012 * sc, rimOuter, bike.rimColor],
            [0.011 * sc, rimInner, bike.rimColor],
          ];
      const sides = lite ? 12 : 20;
      const at = (dz: number, r: number, i: number): Vec3 => {
        const a = (i / sides) * Math.PI * 2;
        return [c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r, c[2] + dz];
      };
      for (let k = 0; k + 1 < sections.length; k++) {
        const [z0, r0, col] = sections[k]!;
        const [z1, r1] = sections[k + 1]!;
        for (let i = 0; i < sides; i++) {
          const q = [at(z0, r0, i), at(z0, r0, i + 1), at(z1, r1, i + 1), at(z1, r1, i)] as const;
          // Seen from outside the wheel: turned toward the axle's end, or away from the hub.
          const n = norm3(cross3(sub3(q[1], q[0]), sub3(q[3], q[0])));
          const mid: Vec3 = [(q[0][0] + q[2][0]) / 2 - c[0], (q[0][1] + q[2][1]) / 2 - c[1], 0];
          const out = n[0] * mid[0] + n[1] * mid[1] + n[2] * (z0 + z1);
          const face = out >= 0 ? q : ([q[3], q[2], q[1], q[0]] as const);
          b.quad(face[0], face[1], face[2], face[3], col, 0.92);
        }
      }
      // Six spokes, flat blades from the hub to the rim's inner edge, both faces.
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const [dx, dy] = [Math.cos(a), Math.sin(a)];
        const hw = 0.004 * sc;
        const p = (r: number, s: number): Vec3 => [
          c[0] + dx * r - dy * s,
          c[1] + dy * r + dx * s,
          c[2],
        ];
        const quad = [
          p(0.03 * sc, -hw),
          p(rimInner, -hw),
          p(rimInner, hw),
          p(0.03 * sc, hw),
        ] as const;
        b.quad(quad[0], quad[1], quad[2], quad[3], SPOKE);
        b.quad(quad[3], quad[2], quad[1], quad[0], SPOKE);
      }
    };
    // The broken end: a ring of splintered points in the pale inside color of the metal, longer and
    // shorter in turn, standing out from the tube's cut.
    const jagged = (end: Vec3, toward: Vec3, radius: number): void => {
      if (!b || lite) return;
      const [p, q] = [turn(end), turn(toward)];
      const axis = norm3(sub3(p, q));
      const seed: Vec3 = Math.abs(axis[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
      const u = norm3(cross3(axis, seed));
      const w = cross3(axis, u);
      const r = halfTube(radius);
      const ring = (k: number, reach: number): Vec3 => {
        const t = (k / 6) * Math.PI * 2;
        return [
          p[0] + (u[0] * Math.cos(t) + w[0] * Math.sin(t)) * r + axis[0] * reach,
          p[1] + (u[1] * Math.cos(t) + w[1] * Math.sin(t)) * r + axis[1] * reach,
          p[2] + (u[2] * Math.cos(t) + w[2] * Math.sin(t)) * r + axis[2] * reach,
        ];
      };
      for (let k = 0; k < 6; k++) {
        const apex = (k + 0.5) / 6;
        const t = apex * Math.PI * 2;
        const tip: Vec3 = [
          p[0] +
            axis[0] * r * (k % 2 === 0 ? 4.2 : 1.9) +
            (u[0] * Math.cos(t) + w[0] * Math.sin(t)) * r * 0.5,
          p[1] +
            axis[1] * r * (k % 2 === 0 ? 4.2 : 1.9) +
            (u[1] * Math.cos(t) + w[1] * Math.sin(t)) * r * 0.5,
          p[2] +
            axis[2] * r * (k % 2 === 0 ? 4.2 : 1.9) +
            (u[2] * Math.cos(t) + w[2] * Math.sin(t)) * r * 0.5,
        ];
        const [a0, a1] = [ring(k, 0), ring(k + 1, 0)];
        // Both faces, so the splinters show from either side.
        b.tri(a0, a1, tip, SPLINTER);
        b.tri(a1, a0, tip, SPLINTER, 0.8);
      }
    };
    const stubTop =
      half === 'front'
        ? ([
            v(bike.topTube.front),
            along(v(bike.topTube.front), v(bike.topTube.rear), STUB),
          ] as const)
        : ([
            v(bike.topTube.rear),
            along(v(bike.topTube.rear), v(bike.topTube.front), STUB),
          ] as const);
    const stubDown =
      half === 'front'
        ? ([
            v(bike.downTubeFront),
            along(v(bike.downTubeFront), v(bike.bottomBracket), STUB + 0.06),
          ] as const)
        : ([
            v(bike.bottomBracket),
            along(v(bike.bottomBracket), v(bike.downTubeFront), STUB + 0.06),
          ] as const);
    rod(stubTop[0], stubTop[1], T.top);
    rod(stubDown[0], stubDown[1], T.down, 6);
    jagged(stubTop[1], stubTop[0], T.top);
    jagged(stubDown[1], stubDown[0], T.down);
    if (half === 'front') {
      const headTop = v(bike.headTubeTop);
      const headBottom = v(bike.headTubeBottom);
      rod(headBottom, headTop, T.top * 1.15);
      const steer = v(bike.steererTop);
      rod(headTop, steer, T.stay * 1.5, 4);
      const clamp = v(bike.barClamp);
      rod(steer, clamp, T.top * 0.8, 4);
      // Bars: the tops across the clamp and the drops curling forward and down, as the rider's.
      const half3 = bike.barWidth / 2;
      rod([-half3, clamp[1], clamp[2]], [half3, clamp[1], clamp[2]], 0.0125, 5);
      for (const x of [-half3, half3]) {
        rod([x, clamp[1], clamp[2]], [x, bike.dropGrip[0], bike.dropGrip[1]], 0.0125, 4);
      }
      for (const x of [-1, 1]) {
        rod(
          [x * 0.05, bike.forkCrown[0], bike.forkCrown[1]],
          [x * 0.055, bike.frontAxle[0], bike.frontAxle[1]],
          T.fork,
          3,
        );
      }
      wheelAt(bike.frontAxle);
    } else {
      const seatTop = v(bike.seatTubeTop);
      const bracket = v(bike.bottomBracket);
      rod(bracket, seatTop, T.seat);
      const post = along(seatTop, bracket, -0.14);
      rod(seatTop, post, T.seat * 0.72);
      if (b) {
        const y = bike.saddleCenter[0] - 0.025;
        const half = bike.saddleLength / 2;
        limb(
          b,
          turn([0, y, bike.saddleCenter[1] - half]),
          turn([0, y, bike.saddleCenter[1] + half]),
          0.025 * tube * sc,
          0.025 * tube * sc,
          BIB,
          5,
        );
      }
      for (const x of [-1, 1]) {
        rod(
          [x * 0.015, bike.bottomBracket[0], bike.bottomBracket[1]],
          [x * 0.06, bike.rearAxle[0], bike.rearAxle[1]],
          T.stay,
          3,
        );
        rod(
          [x * 0.012, bike.seatTubeTop[0] - 0.03, bike.seatTubeTop[1] + 0.008],
          [x * 0.06, bike.rearAxle[0], bike.rearAxle[1]],
          T.stay,
          3,
        );
      }
      // The crank arms on the bracket, a chainring between.
      rod([0.07, bracket[1] + 0.17, bracket[2]], [0.07, bracket[1] - 0.17, bracket[2]], 0.012, 4);
      wheelAt(bike.rearAxle);
    }
    return {
      hand,
      tube: [turn(stubTop[0]), turn(stubTop[1])],
      wheel: turn(v(half === 'front' ? bike.frontAxle : bike.rearAxle)),
    };
  };
  // The hold: three quarters of the way down the top tube's stub.
  const frontHold = lerp3(
    v(bike.topTube.front),
    along(v(bike.topTube.front), v(bike.topTube.rear), STUB),
    0.75,
  );
  const rearHold = lerp3(
    v(bike.topTube.rear),
    along(v(bike.topTube.rear), v(bike.topTube.front), STUB),
    0.75,
  );
  return {
    front: make(frontHold, FRONT_HAND, 'front'),
    rear: make(rearHold, REAR_HAND, 'rear'),
  };
}
/** The hands, at the riders' world scale: under the shoulders, out to each side and forward, the elbows bent. */
const FRONT_HAND: Vec3 = [-0.5 * WORLD_SCALE, 1.31 * WORLD_SCALE, 0.27 * WORLD_SCALE];
const REAR_HAND: Vec3 = [0.48 * WORLD_SCALE, 1.3 * WORLD_SCALE, 0.25 * WORLD_SCALE];

/**
 * The rider who got off: the roadside person (the riders' own body standing up) dressed as a rider:
 * his helmet and glasses, jersey, dark shorts, bare legs and big white shoes, a half of his bike in
 * each hand with the hands on the frame stubs.
 */
/** His neck under the big head: thicker than a roadside person's, as the head is bigger. */
const NECK = { x: 0.068, z: 0.072 } as const;
/** How tall his jersey's collar stands over the shirt's own, and the neck that shows above it, figure meters. */
const COLLAR = 0.028;
const NECK_SHOWS = 0.03;

/**
 * Under the photo head, in the head's frame: a rounded skin base that closes the head's cut neck (its top
 * edge over that cut, its underside curving in like a bobblehead's), a plain neck down into the body, and a
 * neat cycling-jersey collar: a band standing round the neck, its top rolled a shade darker, a zip in front.
 * `cut` is the head's cut neck end below the pivot, `collar` the shirt's collar top's.
 */
function photoNeck(
  cut: number,
  collar: number,
  size: { x: number; z: number; cz: number },
  jersey: number,
): Lump {
  const ring = (y: number, rx: number, rz: number, cz: number, color: number): Ring => ({
    c: [0, y, cz],
    u: [rx, 0, 0],
    v: [0, 0, rz],
    color,
  });
  const skin = HEAD_SKIN;
  const { x, z, cz } = size;
  const lump = new Lump();
  lump.loft(
    [
      ring(cut + 0.03, 0, 0, cz, skin),
      ring(cut + 0.012, x * 1.03, z * 1.03, cz, skin),
      ring(cut, x * 1.03, z * 1.03, cz, skin),
      ring(cut - 0.022, x * 0.8, z * 0.74, cz * 0.8, skin),
      ring(cut - 0.036, NECK.x * 1.3, NECK.z * 1.3, cz * 0.4, skin),
      ring(cut - 0.046, NECK.x, NECK.z, 0, skin),
      ring(collar - 0.07, NECK.x, NECK.z, 0, skin),
      ring(collar - 0.08, 0, 0, 0, skin),
    ],
    14,
  );
  // The jersey's collar: a band round the neck from inside the shirt's own collar, its top edge rolled.
  const rim = shade(jersey, 0.72);
  const [bx, bz] = [NECK.x + 0.012, NECK.z + 0.012];
  lump.loft(
    [
      ring(collar - 0.03, bx, bz, 0, jersey),
      ring(collar + COLLAR, bx, bz, 0, jersey),
      ring(collar + COLLAR, bx, bz, 0, rim),
      ring(collar + COLLAR, NECK.x + 0.002, NECK.z + 0.002, 0, rim),
      ring(collar, NECK.x + 0.002, NECK.z + 0.002, 0, rim),
    ],
    12,
  );
  // The zip: a pale line down the collar's front.
  const zf = -bz - 0.0015;
  lump.patch(
    [
      [
        [-0.004, collar + COLLAR - 0.002, zf],
        [0.004, collar + COLLAR - 0.002, zf],
      ],
      [
        [-0.004, collar - 0.004, zf],
        [0.004, collar - 0.004, zf],
      ],
    ],
    () => 0xd8d4c6,
    [0, 0, -1],
  );
  return lump;
}

/** The photo head's neck: its cut end's height in the head's frame and its half-width and half-depth (life). */
const photoNeckEnd = (): { y: number; x: number; z: number; cz: number } => {
  const g = photoHeadGeometry();
  const p = g.getAttribute('position');
  let y = Infinity;
  for (let i = 0; i < p.count; i++) y = Math.min(y, p.getY(i));
  let [x, lo, hi] = [0, Infinity, -Infinity];
  for (let i = 0; i < p.count; i++) {
    if (p.getY(i) > y + 0.004) continue;
    x = Math.max(x, Math.abs(p.getX(i)));
    lo = Math.min(lo, p.getZ(i));
    hi = Math.max(hi, p.getZ(i));
  }
  return { y, x, z: (hi - lo) / 2, cz: (hi + lo) / 2 };
};

export function brokenBikeRider(b: PropBuilder, head: BrokenBikeHead = BROKEN_BIKE_HEAD) {
  const halves = bikeHalves(b);
  const S = PERSON_SCALE;
  // The figure faces -z and is turned to face +z when placed: its x and z are his reversed.
  const fig = (p: Vec3): Vec3 => [-p[0] / S, p[1] / S, -p[2] / S];
  const look = {
    ...lookOf(0),
    skin: RIG.skin,
    jersey: BROKEN_BIKE_KIT.shirt,
    trousers: BIB,
    long: false,
    shoe: SHOE,
    build: 1,
    height: 1,
  };
  const spec: FigureSpec = {
    ...POSES.standing,
    // Feet planted a shoulder apart, the chest up, holding the halves out with the elbows bent and out.
    pitch: 0.04,
    drop: 0.01,
    feet: [
      { x: -0.15, z: 0, turn: 0.15 },
      { x: 0.15, z: 0, turn: -0.15 },
    ],
    arms: [
      { abs: fig(halves.rear.hand), hint: [-0.9, -0.55, 0.35] },
      { abs: fig(halves.front.hand), hint: [0.9, -0.55, 0.35] },
    ],
  };
  // Protected likenesses retain their established scale independently of the racing style.
  const likenessRig = { ...RIG, head: 1.5 };
  const friend = head === 'friend' ? friendHead(likenessRig) : null;
  const photo = head === 'photo' ? photoHeadHang(likenessRig) : null;
  // The photo head sits on a neck over a jersey collar: its pivot rises until the head's base (under its cut
  // neck) is a hand's breadth of neck above the collar.
  const end = photoNeckEnd();
  const raise = photo
    ? BODY.collarTop + COLLAR + NECK_SHOWS + 0.046 - end.y * photo.scale - BODY.headY
    : 0;
  const { geometry, joints } = buildFigure(spec, look, {
    cycling: true,
    // A compact, sturdy body under the big head: shorter legs, a little broader.
    physique: RIDER_BUILD,
    extras: {
      shrug: 0.025,
      ...(photo
        ? {
            head: {
              lump: photoNeck(
                end.y * photo.scale,
                BODY.collarTop - BODY.headY - raise,
                { x: end.x * photo.scale, z: end.z * photo.scale, cz: end.cz * photo.scale },
                bolder(BROKEN_BIKE_KIT.shirt, RIG.style),
              ),
              scale: 1,
              lift: 0,
            },
            headRaise: raise,
          }
        : friend
          ? { head: friend }
          : { helmet: BROKEN_BIKE_KIT.cap }),
      // Fists on the frame stubs, palms down over the tubes.
      grip: { hand: 'fist', palm: [0, -1, 0] },
    },
  });
  // The photo head is painted in its own material, so he and his head stand in a crowd of their own ('photo').
  b.tag = photo ? 'photo' : 'people';
  b.placeFigure(geometry, S);
  if (photo) {
    // The head: the photo head hung at the neck, in the figure's own space (the placement turns both together).
    const head = photoHeadGeometry().clone();
    head.applyMatrix4(
      new Matrix4()
        .makeTranslation(joints.head.x, joints.head.y, joints.head.z)
        .multiply(new Matrix4().makeScale(photo.scale, photo.scale, photo.scale)),
    );
    b.placeFigure(head, S);
  }
  if (friend || photo) {
    // The helmet is off: set down on the ground on its rim about half a metre from his feet, away from the
    // road, a little askew, its vents up.
    const lying = helmetLump({ helmet: BROKEN_BIKE_KIT.cap }, 10, 3, true).build();
    lying.applyMatrix4(
      new Matrix4()
        .makeScale(RIG.head, RIG.head, RIG.head)
        .premultiply(new Matrix4().makeRotationY(0.7))
        .premultiply(new Matrix4().makeRotationX(0.06)),
    );
    lying.computeBoundingBox();
    const box = lying.boundingBox!;
    // Figure space: the figure is turned half way about y when placed, so away from the road is -x here.
    const away = HELMET_FROM_FEET / S;
    lying.applyMatrix4(
      new Matrix4().makeTranslation(
        -(0.13 + away) - (box.max.x + box.min.x) / 2,
        -box.min.y,
        0.05 - (box.max.z + box.min.z) / 2,
      ),
    );
    b.placeFigure(lying, S);
  }
  // One scuffed knee, on the leg nearer the road.
  const knee = joints.knees[1];
  limb(
    b,
    [-knee.x * S, knee.y * S, -knee.z * S + 0.1],
    [-knee.x * S, knee.y * S, -knee.z * S + 0.14],
    0.07,
    0.06,
    SCUFF,
    5,
  );
  return joints;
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
