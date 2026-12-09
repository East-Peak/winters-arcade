import { appearanceHelmet, LENS_TINTS, type RiderAppearance } from './riderAppearance';
import {
  type BufferGeometry,
  CircleGeometry,
  Color,
  DataTexture,
  DoubleSide,
  Camera,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  MeshToonMaterial,
  NearestFilter,
  Object3D,
  RedFormat,
  Quaternion,
  SRGBColorSpace,
  UnsignedByteType,
  Vector3,
} from 'three';
import { exertionOfEffort, leanOf } from './exertion';
import { pedalPoint, solveArm, solveLeg, type Point, type Vec3 } from './legIk';
import { blobRings, Lump, tubeRings, type Ring, type V3 } from './lump';
import { PALETTE } from './palette';
import type { Posture } from './view';

/**
 * Real dimensions, a 56 cm race road bike and an adult rider of about 1.8 m, in meters. The model
 * is in the lean group's space (x right, y up, forward is -z) with the road at y = 0 and the
 * wheelbase centered on z = 0; the bike is first described in its own side plane (bottom bracket
 * at the origin, x forward, y up) and converted.
 */
const BB_Y = 0.27; // bottom bracket height above the road (a 0.07 drop below the axles)
const BB_Z = 0.09; // puts the wheelbase's middle at z = 0
/** A point in the bike's side plane (x forward, y up from the bottom bracket) as [y, z] in lean space. */
const side = (x: number, y: number): [number, number] => [BB_Y + y, BB_Z - x];

export const BRACKET: Point = [BB_Y, BB_Z];
export const CRANK = 0.1725;
export const THIGH = 0.45; // hip joint to knee (a 56 cm frame fits a rider of about 1.83 m)
export const SHIN = 0.44; // knee to ankle
export const UPPER_ARM = 0.31;
export const FOREARM = 0.26; // to the grip: the hand's centre is at the wrist end
const WHEEL_R = 0.34; // 700c with a tire
/** The rim is 50 mm deep and dark; the tire on it is thin. */
const RIM_DEPTH = 0.05;
const TIRE_DEPTH = 0.025;
const REAR_AXLE = side(-0.407, 0.07);
const FRONT_AXLE = side(0.585, 0.07);
const SEAT_ANGLE = (73.5 * Math.PI) / 180;
const HEAD_ANGLE = (73 * Math.PI) / 180;
const SEAT_TUBE_TOP = side(-0.148, 0.499);
const HEAD_TUBE_TOP = side(0.39, 0.565);
const HEAD_TUBE_BOTTOM = side(0.425, 0.45); // a 12 cm head tube: the fork crown sits under it
/**
 * The fork crown: a solid dark piece 3.5 cm tall and about 11 cm wide, 1 cm over the front tire's
 * top, with the head tube's bottom meeting its top and the blades growing out of its ends.
 */
const CROWN_HEIGHT = 0.035;
const FORK_CROWN_Y = FRONT_AXLE[0] + WHEEL_R + 0.01 + CROWN_HEIGHT / 2;
/** The crown's center on the head tube's axis at that height (the tube leans back going up). */
const FORK_CROWN_Z = HEAD_TUBE_BOTTOM[1] + (FORK_CROWN_Y - HEAD_TUBE_BOTTOM[0]) * 0.306;
/** Lowered seatpost contact keeps bent knees with the low shoes and athletic pelvis. */
const SADDLE_TOP = side(-0.2046, 0.655);
const SADDLE_LENGTH = 0.26;
const STEERER_TOP: [number, number] = [
  HEAD_TUBE_TOP[0] + 0.025 * Math.sin(HEAD_ANGLE),
  HEAD_TUBE_TOP[1] + 0.025 * Math.cos(HEAD_ANGLE),
];
/** Stem level to a few degrees down: the clamp is a touch under the steerer's top. */
const BAR_CLAMP = side(0.49, 0.578);
const BAR_HALF_WIDTH = 0.18; // bar 0.36 center to center at the hoods
/** The saddle sits forward on its rails: the rider is on its back two thirds. */
const SADDLE_CENTER: [number, number] = [SADDLE_TOP[0], SADDLE_TOP[1] - 0.05];
/** The tube along which a point moves `t` metres from the head tube top toward its bottom. */
const alongHeadTube = (t: number): [number, number] => [
  HEAD_TUBE_TOP[0] - t * Math.sin(HEAD_ANGLE),
  HEAD_TUBE_TOP[1] - t * Math.cos(HEAD_ANGLE),
];
const TOP_TUBE_FRONT = alongHeadTube(0.03);
/** The down tube meets the head tube 9.5 cm below its top, so the front tire clears it by 2 cm. */
const DOWN_TUBE_FRONT = alongHeadTube(0.095);
const TOP_TUBE_REAR: [number, number] = [
  SEAT_TUBE_TOP[0] - 0.005 * Math.sin(SEAT_ANGLE),
  SEAT_TUBE_TOP[1] + 0.005 * Math.cos(SEAT_ANGLE),
];
/** Chunky modern tubes: an aero down tube, a thick seat tube, stays and fork blades that are not wires. */
export const TUBE_RADIUS = { down: 0.027, top: 0.0185, seat: 0.0215, stay: 0.0105, fork: 0.0145 };
/** Limb radii in meters at life size (the thigh and upper arm at their top, the calf at its fullest). */
export const RACER_STYLE = {
  head: 1.3,
  hand: 1.3,
  shoe: 1.3,
  quad: 1.15,
  calf: 1.05,
  glute: 1.1,
  arm: 1,
  shoulder: 1,
  chest: 1,
  joint: 1,
  sockFraction: 0.48,
  sleeveFraction: 0.88,
} as const;

export const LIMB_RADIUS = {
  thigh: 0.085,
  thighKnee: 0.05525,
  calf: 0.06725,
  ankle: 0.034,
  upperArm: 0.05,
  forearm: 0.04,
  forearmWrist: 0.025,
};

/** The hip joint, about 9 cm above the saddle top and 6 cm behind its middle (the back two thirds). */
export const HIP: Point = [SADDLE_TOP[0] + 0.09, SADDLE_TOP[1] + 0.02];
/**
 * Rider and bike are drawn this much larger than the game's 1.3 actor scale, together and
 * uniformly (nothing is fattened): so the bunch reads from the high chase camera.
 */
export const ROUND_SCALE = 1.15;
/** Ankle offset in the shoe frame: sole at the ball station plus the pedal half-height. */
const ANKLE_UP = 0.065 + 0.0075;
const ANKLE_BACK = 0.08;
/** The wheels turn this many times as fast as the crank: cosmetic, kept low so spokes do not alias. */
const WHEEL_PER_CRANK = 1.5;

// The pelvis is centred 2 cm ahead of the hip joint, so the rump stays within 6 cm behind it.
const TORSO_POSITION = new Vector3(0, HIP[0], HIP[1] - 0.02);
const TORSO_PITCH = -0.95;
const SHOULDER_X = 0.17; // shoulder joints 0.34 apart: narrow, rolled forward and down
// The shoulder joint in the torso's own frame: up the lumbar axis and, because the back curves
// over, 9.5 cm forward of it. The chord from hip to shoulder stays 0.50 long.
const SHOULDER_Y = 0.48;
const SHOULDER_Z = -0.095;
/** The shoulder joint in torso space, per side and before the chunk and torso length factors. */
export const SHOULDER = { x: SHOULDER_X, y: SHOULDER_Y, z: SHOULDER_Z };
const HIP_X = 0.09; // hip joints 0.18 apart
/** Half the shoe's width at its widest, at life: the crank's outer face sits 5 mm clear of it. */
const SHOE_HALF = 0.0504;
const CRANK_HALF = 0.0075; // the crank arm is 1.5 cm thick
/** Where the crank arm sits for a pedal centered at `pedalX` and a shoe `shoe` times life size. */
const crankArmX = (pedalX: number, shoe: number): number =>
  pedalX - SHOE_HALF * shoe - 0.005 - CRANK_HALF;
const LIFE_ARM_X = crankArmX(HIP_X + 0.0385, 1);

/**
 * A modern compact aero bar in the side plane (y, z) and its width (x). Flattened level tops
 * across the clamp, then each side runs forward 2 cm and curves through a tight bend (reach 8 cm to
 * its farthest-forward point, drop 12 cm) into a short 4 cm tail angled 12 degrees down toward the
 * rear. The hood is its own part: 7.2 cm long and 4.5 cm deep, with a low front lip.
 * The hoods are toed in 10 degrees (hands 0.344 apart); the drops reach 0.36 at the tail ends.
 */
const HOOD_LENGTH = 0.072;
const HORN_HEIGHT = 0.032; // low front lip above the bar centerline
const HOOD_TOE_IN = HOOD_LENGTH * Math.tan((10 * Math.PI) / 180);
const BAR_REACH = 0.08;
const BAR_DROP = 0.12;
const TAIL_LENGTH = 0.04;
const TAIL_ANGLE = 12; // degrees down toward the rear
const DROP_HALF_WIDTH = 0.18;
const TOPS_SECTION = [0.032, 0.016] as const; // front to back, tall
const LEVER_LENGTH = 0.1;
function barPath(): {
  points: [number, number, number][];
  hoodStart: [number, number];
  hoodFront: [number, number];
  hand: [number, number];
  drop: [number, number];
  tailEnd: [number, number];
  radius: number;
} {
  const tail = (TAIL_ANGLE * Math.PI) / 180;
  // The bend turns from forward (180 degrees) to the tail's heading; its radius sets the drop.
  const radius = (BAR_DROP - (TAIL_LENGTH * Math.sin(tail)) / 2) / (1 + Math.cos(tail));
  const topLength = BAR_REACH - radius;
  const hoodStart: [number, number] = [BAR_CLAMP[0], BAR_CLAMP[1]];
  const hoodFront: [number, number] = [BAR_CLAMP[0], BAR_CLAMP[1] - HOOD_LENGTH];
  const wide = BAR_HALF_WIDTH;
  const narrow = BAR_HALF_WIDTH - HOOD_TOE_IN;
  const points: [number, number, number][] = [
    [BAR_CLAMP[0], BAR_CLAMP[1], wide],
    [BAR_CLAMP[0], BAR_CLAMP[1] - topLength, wide],
  ];
  // A heading is the angle of the direction (dz, dy) = (cos, sin): 0 points rearward, 180 forward,
  // 270 straight down.
  let [y, z] = points[1]!;
  let heading = Math.PI;
  const turn = Math.PI - tail;
  const steps = 5;
  for (let i = 1; i <= steps; i++) {
    const a1 = Math.PI + (turn * i) / steps;
    z += radius * (Math.sin(a1) - Math.sin(heading));
    y += radius * (-Math.cos(a1) + Math.cos(heading));
    heading = a1;
    const u = i / steps;
    // Toed in along the hood, then flaring out through the drop to the tail's end.
    const x =
      u < 0.5
        ? wide - HOOD_TOE_IN * (u / 0.5)
        : narrow + (DROP_HALF_WIDTH - 0.01 - narrow) * ((u - 0.5) / 0.5);
    points.push([y, z, x]);
  }
  const tailStart: [number, number] = [y, z];
  const end: [number, number] = [
    y - TAIL_LENGTH * Math.sin(tail),
    z + TAIL_LENGTH * Math.cos(tail),
  ];
  points.push([end[0], end[1], DROP_HALF_WIDTH]);
  const drop: [number, number] = [(tailStart[0] + end[0]) / 2, (tailStart[1] + end[1]) / 2];
  // The hand sits on the hood's body behind the horn, its wrist level with the bar top.
  const hand: [number, number] = [BAR_CLAMP[0] + 0.018, BAR_CLAMP[1] - 0.045];
  return { points, hoodStart, hoodFront, hand, drop, tailEnd: end, radius };
}
const BAR = barPath();

/** Five representative cassette steps; the chain uses the middle gear. */
const CASSETTE_RADII = [0.07, 0.058, 0.047, 0.035, 0.0225] as const;
const CASSETTE_X0 = 0.028;
const CASSETTE_STEP = 0.007;
const COG = 2;
const COG_X = CASSETTE_X0 + COG * CASSETTE_STEP + 0.0035;
const CHAINRING_X = 0.044;
const PULLEY_R = 0.02;
const UPPER_PULLEY: [number, number] = [REAR_AXLE[0] - 0.095, REAR_AXLE[1] + 0.025];
const LOWER_PULLEY: [number, number] = [REAR_AXLE[0] - 0.16, REAR_AXLE[1] + 0.05];
const DERAILLEUR_BODY: V3 = [0.083, REAR_AXLE[0] - 0.036, REAR_AXLE[1] + 0.025];

/**
 * A closed polygon tangent to the chainring, cog and both jockey wheels. Opposite winding at
 * the upper pulley makes the S. Intersections of tangent lines keep the low-poly chords outside
 * the wheels; sampling points ON circles instead would cut through them. Points are [y, z, x].
 */
const CHAIN_PATH: [number, number, number][] = (() => {
  const wheels = [
    { c: BRACKET, r: 0.1, x: CHAINRING_X, turn: 1, corners: 6 },
    { c: REAR_AXLE, r: CASSETTE_RADII[COG], x: COG_X, turn: 1, corners: 4 },
    { c: UPPER_PULLEY, r: PULLEY_R, x: COG_X, turn: -1, corners: 3 },
    { c: LOWER_PULLEY, r: PULLEY_R, x: COG_X, turn: 1, corners: 3 },
  ];
  const exits = wheels.map((a, i) => {
    const b = wheels[(i + 1) % wheels.length]!;
    const dy = b.c[0] - a.c[0],
      dz = b.c[1] - a.c[1];
    const length = Math.hypot(dy, dz);
    const along = (a.r - a.turn * b.turn * b.r) / length;
    const across = Math.sqrt(1 - along * along) * a.turn;
    return Math.atan2(along * dz - across * dy, along * dy + across * dz);
  });
  const path: [number, number, number][] = [];
  wheels.forEach((wheel, i) => {
    const previous = (i + wheels.length - 1) % wheels.length;
    const entry = exits[previous]! + (wheels[previous]!.turn === wheel.turn ? 0 : Math.PI);
    const tau = Math.PI * 2;
    const sweep = ((((exits[i]! - entry) * wheel.turn) % tau) + tau) % tau;
    const step = (sweep * wheel.turn) / wheel.corners;
    const radius = wheel.r / Math.cos(step / 2);
    for (let j = 0; j < wheel.corners; j++) {
      const angle = entry + (j + 0.5) * step;
      path.push([
        wheel.c[0] + radius * Math.cos(angle),
        wheel.c[1] + radius * Math.sin(angle),
        wheel.x,
      ]);
    }
  });
  return [...path, [...path[0]!]];
})();

/** The bike's key dimensions, for the tests and the annotated drawings. */
export const BIKE = {
  wheelRadius: WHEEL_R,
  rimDepth: RIM_DEPTH,
  tireDepth: TIRE_DEPTH,
  rimColor: 0x1d1d23,
  forkCrown: [FORK_CROWN_Y, FORK_CROWN_Z] as [number, number],
  wheelbase: REAR_AXLE[1] - FRONT_AXLE[1],
  seatAngle: SEAT_ANGLE,
  headAngle: HEAD_ANGLE,
  seatTubeTop: SEAT_TUBE_TOP,
  headTubeTop: HEAD_TUBE_TOP,
  headTubeBottom: HEAD_TUBE_BOTTOM,
  topTube: { front: TOP_TUBE_FRONT, rear: TOP_TUBE_REAR, radius: TUBE_RADIUS.top },
  downTubeFront: DOWN_TUBE_FRONT,
  steererTop: STEERER_TOP,
  barClamp: BAR_CLAMP,
  barWidth: BAR_HALF_WIDTH * 2,
  saddleTop: SADDLE_TOP,
  saddleCenter: SADDLE_CENTER,
  saddleLength: SADDLE_LENGTH,
  rearAxle: REAR_AXLE,
  frontAxle: FRONT_AXLE,
  bottomBracket: BRACKET,
  /** The bar's hood and drop grips [y, z], and how far the bar drops from hood to the lowest point. */
  hood: BAR.hand,
  hoodStart: BAR.hoodStart,
  hoodFront: BAR.hoodFront,
  hoodLength: HOOD_LENGTH,
  hornHeight: HORN_HEIGHT,
  dropGrip: BAR.drop,
  barDrop: BAR_CLAMP[0] - BAR.drop[0],
  barReach: BAR_CLAMP[1] - Math.min(...BAR.points.map((p) => p[1])),
  tail: { length: TAIL_LENGTH, angle: TAIL_ANGLE, end: BAR.tailEnd },
  topsSection: TOPS_SECTION,
  dropWidth: DROP_HALF_WIDTH * 2,
  handSpacing: 2 * (BAR_HALF_WIDTH - HOOD_TOE_IN * (0.045 / HOOD_LENGTH)),
  hoodToeIn: (Math.atan(HOOD_TOE_IN / HOOD_LENGTH) * 180) / Math.PI,
  lever: {
    length: LEVER_LENGTH,
    top: [BAR_CLAMP[0] - 0.015, BAR_CLAMP[1] - HOOD_LENGTH] as [number, number],
    bottom: [BAR_CLAMP[0] - 0.015 - LEVER_LENGTH, BAR_CLAMP[1] - HOOD_LENGTH + 0.018] as [
      number,
      number,
    ],
  },
  cassette: { radii: CASSETTE_RADII },
  drivetrain: {
    upperPulley: UPPER_PULLEY,
    lowerPulley: LOWER_PULLEY,
    pulleyRadius: PULLEY_R,
    cogRadius: CASSETTE_RADII[COG],
    path: CHAIN_PATH,
  },
  chainring: { arms: 5, x: CHAINRING_X },
  crank: { innerFace: LIFE_ARM_X - CRANK_HALF, outerFace: LIFE_ARM_X + CRANK_HALF },
  forkBladeTop: { x: 0.05, y: FORK_CROWN_Y },
  rotor: { innerRadius: 0.047 },
  /** Closer than this the wheels show spokes; farther, a faint blur disc (fine spokes alias at range). */
  spokeNearDistance: 4,
  rim: {
    depth: RIM_DEPTH,
    outer: WHEEL_R - TIRE_DEPTH - 0,
    inner: WHEEL_R - TIRE_DEPTH - RIM_DEPTH,
    tireInner: WHEEL_R - TIRE_DEPTH,
  },
};

/** Where the hands go, in lean space for the right side: the ball sits on the bar, which runs through it. */
export const GRIPS = {
  // Grip centers follow the actual hood axis and drop tail.
  hoods: [BIKE.handSpacing / 2, BAR.hand[0], BAR.hand[1]] as Vec3,
  drops: [DROP_HALF_WIDTH - 0.005, BAR.drop[0], BAR.drop[1]] as Vec3,
};

/**
 * The rider's dimensions at a style: 0 is life proportions, 1 is the full arcade caricature (big
 * head and hands, big shoes, a chunkier body, thicker limbs, legs 10% shorter with the bike scaled
 * to match). Every number interpolates linearly. Built into the model once; nothing per frame.
 */
export interface RoundRig {
  style: number;
  appearance?: RiderAppearance;
  /** Uniform scale of the bike and the legs (the feet must still reach the pedals). */
  bike: number;
  hip: Point;
  hipX: number;
  pedalX: number;
  bracket: Point;
  crank: number;
  thigh: number;
  shin: number;
  grips: { hoods: Vec3; drops: Vec3 };
  torso: Vector3;
  /** How much thicker the limbs are; how much wider and deeper the chest and shoulders; the pelvis. */
  limb: number;
  chunkX: number;
  chunkZ: number;
  pelvis: number;
  /** The torso's length (the arcade rider has a shorter, chunkier one). */
  torsoLen: number;
  /** The whole figure, rider and bike together, on top of the actor scale: 1 at life, 1.3 at toy. */
  grow: number;
  /** Thickness of the bike's tubes and the tires' cross-section. */
  tube: number;
  tire: number;
  /** How much the ankle sits higher and further back of the pedal with the bigger shoe (and the smaller legs). */
  ankle: number;
  /** Skin: warmer at toy. */
  skin: number;
  head: number;
  hand: number;
  shoe: number;
  /** The head pivot's height up the torso: the neck gets shorter as the head grows. */
  headPivot: number;
}

export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

export function rigFor(style: number): RoundRig {
  const s = Math.min(1, Math.max(0, Number.isFinite(style) ? style : 0));
  // Keep the 700c bike and leg lengths at adult scale throughout the style dial.
  const B = 1;
  const T = lerp(1, 0.9, s);
  const head = lerp(1, 1 + 2 * (RACER_STYLE.head - 1), s);
  const hipX = HIP_X * lerp(1, 1.3, s);
  const scaled = (g: Vec3): Vec3 => [g[0] * B, g[1] * B, g[2] * B];
  return {
    style: s,
    bike: B,
    hip: [HIP[0] * B, HIP[1] * B],
    hipX,
    // Pedal centers 0.257 apart at life (Q factor 0.146, the pedal body 5.3 cm out from the crank).
    pedalX: hipX + 0.0385,
    bracket: [BRACKET[0] * B, BRACKET[1] * B],
    crank: CRANK * B,
    thigh: THIGH * B,
    shin: SHIN * B,
    grips: { hoods: scaled(GRIPS.hoods), drops: scaled(GRIPS.drops) },
    torso: TORSO_POSITION.clone().multiplyScalar(B),
    limb: lerp(1, 1 + 2 * (RACER_STYLE.quad - 1), s),
    chunkX: lerp(1, RACER_STYLE.shoulder, s),
    chunkZ: lerp(1, RACER_STYLE.chest, s),
    pelvis: lerp(1, 1 + 2 * (RACER_STYLE.glute - 1), s),
    torsoLen: T,
    grow: lerp(1, 1.3, s),
    tube: lerp(1, 1.6, s),
    tire: lerp(1, 1.8, s),
    ankle: B * (1 + (lerp(1, 1.8, s) - 1) * 0.4),
    skin: warmer(PALETTE.skin, s),
    head,
    hand: lerp(1, 1 + 2 * (RACER_STYLE.hand - 1), s),
    shoe: lerp(1, 1 + 2 * (RACER_STYLE.shoe - 1), s),
    // The neck is nearly gone at toy: the chin sinks to the shoulders, the head sits on the torso.
    headPivot: lerp(0.545, 0.5, s) * T + 0.115 * head + 0.02 * s,
  };
}

/** Skin pushed a little toward a warm orange at full style. */
function warmer(hex: number, style: number): number {
  const a = new Color().setHex(hex, SRGBColorSpace);
  const b = new Color().setHex(0xf29a68, SRGBColorSpace);
  return a.lerp(b, 0.4 * style).getHex(SRGBColorSpace);
}

/** A kit color made bolder: more saturated by up to 20% at full style, the same lightness. */
export function bolder(hex: number, style: number): number {
  const c = new Color().setHex(hex, SRGBColorSpace);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl, SRGBColorSpace);
  c.setHSL(hsl.h, Math.min(1, hsl.s * (1 + 0.2 * style)), hsl.l, SRGBColorSpace);
  return c.getHex(SRGBColorSpace);
}

const SOCK = 0xf6f6f2;
const SHOE = 0xfbfbf8;
const SOLE = 0x2a2931;
const HAIR = 0x3a281c;
/** The head pivots a little behind the torso's axis at this local z (the neck leaves forward). */
export const HEAD_Z = -0.095;
const TAPE = 0x1a191f;

export interface JointLink {
  name: string;
  /** Where the end of one segment is, and where the start of the next is (lean space). */
  a: Vector3;
  b: Vector3;
  /** The joint ball (or collar) radius, against the radii of the two segments it joins. */
  ball: number;
  radii: number[];
}

export interface RoundJoints {
  pedals: readonly [Object3D, Object3D];
  ankles: readonly [Object3D, Object3D];
  knees: readonly [Object3D, Object3D];
  hands: readonly [Object3D, Object3D];
  /** Left then right: the hip pivots, and the arms' two segments (the podium stands the rider up by these). */
  hips: readonly [Object3D, Object3D];
  upperArms: readonly [Object3D, Object3D];
  foreArms: readonly [Object3D, Object3D];
  /** Everything that is the bike (frame, wheels, cranks) and the pedals: hidden when the rider stands. */
  bikeParts: readonly Object3D[];
  /** The head's pivot, which keeps it level whatever the back does. */
  head: Object3D;
  /** The body mesh (torso, neck, pockets): the pelvis volume is in it. */
  body: Mesh;
  /** Everything that is the rider and not the bike (so a viewer can show the bike alone). */
  riderParts: Object3D[];
  wheels: readonly [Group, Group];
  crank: Group;
  links: () => JointLink[];
}

export interface RoundBody {
  rig: RoundRig;
  /** The kit as the figure wears it: the colors given, made bolder with the style. */
  kit: Kit;
  lean: Group;
  torso: Group;
  legs: readonly [Mesh, Mesh];
  joints: RoundJoints;
  pedal: (angle: number, posture?: Posture) => void;
  /** Hide the spoke faces of wheels the camera sees edge-on, where the alpha test would speckle. */
  faceCamera: (camera: Camera) => void;
}

export interface Kit {
  jersey: number;
  shorts: number;
  helmet: number;
}

export const shade = (hex: number, f: number): number => {
  const c = new Color().setHex(hex, SRGBColorSpace);
  const out = new Color(c.r * f, c.g * f, c.b * f);
  return out.getHex(SRGBColorSpace);
};

let gradient: DataTexture | null = null;

/** Two tones with a hard step: the lit side, and the shadow side about 35% darker. */
function toonGradient(): DataTexture {
  if (!gradient) {
    gradient = new DataTexture(new Uint8Array([166, 255]), 2, 1, RedFormat, UnsignedByteType);
    gradient.minFilter = NearestFilter;
    gradient.magFilter = NearestFilter;
    gradient.generateMipmaps = false;
    gradient.needsUpdate = true;
  }
  return gradient;
}

/**
 * Life is Lambert, smooth. Above style 0 the figure is lit in two tones (a toon step): forms read
 * as bold blocks, the lit side the kit color and the shadow side the same hue about 35% darker.
 */
const materials = new Map<string, MeshLambertMaterial | MeshToonMaterial>();

/** One material per kind (Lambert or toon, one or two sided), shared by every mesh that asks. */
export const material = (style = 0, double = false): MeshLambertMaterial | MeshToonMaterial => {
  const key = `${style > 0 ? 'toon' : 'lambert'}${double ? '-double' : ''}`;
  let m = materials.get(key);
  if (!m) {
    m =
      style > 0
        ? new MeshToonMaterial({ vertexColors: true, gradientMap: toonGradient() })
        : new MeshLambertMaterial({ vertexColors: true, flatShading: false });
    if (double) m.side = DoubleSide;
    materials.set(key, m);
  }
  return m;
};

const geometries = new Map<string, BufferGeometry>();

/** Geometry built once per `key` and shared by every rider that asks (parts that do not wear a kit). */
export function shared(key: string, make: () => Lump): BufferGeometry {
  let g = geometries.get(key);
  if (!g) {
    g = make().build();
    geometries.set(key, g);
  }
  return g;
}

export const at = (x: number, y: number, z: number): V3 => [x, y, z];

/** A thin round tube between two points, for frame and bars. */
export function rod(lump: Lump, a: V3, b: V3, r: number, color: number, sides = 5): void {
  lump.loft(
    tubeRings(a, b, [
      { t: 0, r, color },
      { t: 1, r, color },
    ]),
    sides,
  );
}

/** A mesh of ready geometry, in the shared material of its style. */
export function meshOf(
  geometry: BufferGeometry,
  parent: Object3D,
  name: string | undefined,
  style: number,
  double = false,
): Mesh {
  const m = new Mesh(geometry, material(style, double));
  if (name) m.name = name;
  // A mesh that stays still against its neighbors may be joined to them by `mergeStatic`; the
  // spokes are found by name each frame (the camera decides if they show), so they stay apart.
  m.userData.merge = name !== 'spokes';
  parent.add(m);
  return m;
}

export function mesh(lump: Lump, parent: Object3D, name?: string, style = 0, double = false): Mesh {
  return meshOf(lump.build(), parent, name, style, double);
}

/** A joint ball: a rounded blob that closes the gap where two segments meet at an angle. */
export function ball(lump: Lump, center: V3, r: number, color: number, sides = 6, lat = 2): void {
  lump.loft(blobRings(center, [r, r, r], lat, color), sides);
}

// ---------------------------------------------------------------- the bike

const RIM_COLOR = 0x1d1d23;

const ROTOR_COLOR = 0x73777f;
const ROTOR_DARK = 0x2e2f36;
const BIKE_ROTOR_INNER = 0.047;
const HUB_COLOR = 0x44464f;
const SPOKE_COLOR = 0x555861;
const CASSETTE_COLOR = 0xa0a4ae;

/** The flat disc of rings at axle position `x`: a pole, then rings out to each radius with a color. */
function discRings(x: number, bands: readonly (readonly [number, number])[], pole: number): Ring[] {
  const ring = (r: number, color: number): Ring => ({
    c: at(x, 0, 0),
    u: at(0, r, 0),
    v: at(0, 0, r),
    color,
  });
  return [ring(0, pole), ...bands.map(([r, color]) => ring(r, color))];
}

let blurShared: MeshBasicMaterial | null = null;
const blurGeometries = new Map<number, CircleGeometry>();

/** The faint dark disc that stands in for spokes at a distance: one material, one disc per size. */
function blurMaterial(): MeshBasicMaterial {
  blurShared ??= new MeshBasicMaterial({
    color: 0x2a2c33,
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
    side: DoubleSide,
  });
  return blurShared;
}
function blurGeometry(radius: number): CircleGeometry {
  let g = blurGeometries.get(radius);
  if (!g) {
    g = new CircleGeometry(radius, 20).rotateY(Math.PI / 2);
    blurGeometries.set(radius, g);
  }
  return g;
}

function wheelGroup(z: number, fat = 1, style = 0, rear = false): Group {
  // `fat` thickens the tire's cross-section (the arcade bike's balloon tires).
  const tireDepth = TIRE_DEPTH * fat;
  const rimOuter = WHEEL_R - tireDepth;
  const rimInner = rimOuter - RIM_DEPTH;
  const group = new Group();
  group.position.set(0, WHEEL_R, z);
  // The parts are the same on every wheel of a kind: built once, shared by every rider.
  const part = (name: string, make: () => Lump, double = false): void => {
    meshOf(shared(`${name}|${fat}|${rear}|${z}`, make), group, name, style, double);
  };
  part('tire', () => {
    const tire = new Lump();
    // A deep dark rim with the tire on it, turned about the axle: one closed solid band (inner
    // edge, outer edge, the tire's rounded crown, and back), so there is no gap at any angle.
    const section = (x: number, r: number, color: number): Ring => ({
      c: at(x, 0, 0),
      u: at(0, r, 0),
      v: at(0, 0, r),
      color,
    });
    const w = 0.0125 * fat;
    tire.loft(
      [
        section(-0.011, rimInner, RIM_COLOR),
        section(-0.012, rimOuter, RIM_COLOR),
        section(-w, WHEEL_R - 0.004, PALETTE.tire),
        section(w, WHEEL_R - 0.004, PALETTE.tire),
        section(0.012, rimOuter, RIM_COLOR),
        section(0.011, rimInner, RIM_COLOR),
      ],
      24,
      undefined,
      true,
    );
    return tire;
  });
  // Twenty fine spokes, thin 3 mm blades from the hub flange to the rim's inner edge, in a
  // mid-dark gray, on two planes either side of the wheel's middle.
  part(
    'spokes',
    () => {
      const spokes = new Lump();
      for (let k = 0; k < 20; k++) {
        const angle = (k / 20) * Math.PI * 2;
        const dy = Math.cos(angle);
        const dz = Math.sin(angle);
        const x = k % 2 === 0 ? 0.004 : -0.004;
        const half = 0.0015;
        const point = (r: number, side: number): V3 =>
          at(x, r * dy - side * half * dz, r * dz + side * half * dy);
        spokes.patch(
          [
            [point(0.026, -1), point(0.026, 1)],
            [point(rimInner + 0.004, -1), point(rimInner + 0.004, 1)],
          ],
          () => SPOKE_COLOR,
          [1, 0, 0],
        );
      }
      return spokes;
    },
    true,
  );
  // Beyond a few meters fine spokes shimmer; a faint dark disc stands in for them.
  const blur = new Mesh(blurGeometry(rimInner), blurMaterial());
  blur.name = 'blur';
  blur.visible = false;
  group.add(blur);
  // The hub shell, about 5 cm across and dark, for the spokes, rotor and cassette to sit on.
  part('hub', () => {
    const hub = new Lump();
    hub.loft(
      tubeRings(
        at(-0.045, 0, 0),
        at(0.045, 0, 0),
        [
          { t: 0, r: 0.02, color: HUB_COLOR },
          { t: 0.18, r: 0.027, color: HUB_COLOR },
          { t: 0.5, r: 0.021, color: HUB_COLOR },
          { t: 0.82, r: 0.027, color: HUB_COLOR },
          { t: 1, r: 0.02, color: HUB_COLOR },
        ],
        { start: 'shallow', end: true },
      ),
      8,
    );
    return hub;
  });
  // The disc rotor on the left (non-drive) side: 0.16 m, a darker gray ring round a dark inner disc.
  part(
    'rotor',
    () => {
      const rotor = new Lump();
      rotor.loft(
        discRings(
          -0.042,
          [
            [BIKE_ROTOR_INNER, ROTOR_DARK],
            [BIKE_ROTOR_INNER + 0.002, ROTOR_COLOR],
            [0.08, ROTOR_COLOR],
          ],
          ROTOR_DARK,
        ),
        20,
      );
      return rotor;
    },
    true,
  );
  if (rear) {
    part('cassette', () => {
      // Five representative cogs, 140 mm inboard down to 45 mm outboard (before bike scale).
      const ring = (x: number, r: number): Ring => ({
        c: at(x, 0, 0),
        u: at(0, r, 0),
        v: at(0, 0, r),
        color: CASSETTE_COLOR,
      });
      const steps: Ring[] = [ring(CASSETTE_X0, 0)];
      CASSETTE_RADII.forEach((r, i) => {
        const x = CASSETTE_X0 + i * CASSETTE_STEP;
        steps.push(ring(x, r), ring(x + CASSETTE_STEP - 0.0005, r));
      });
      steps.push(ring(CASSETTE_X0 + 4 * CASSETTE_STEP + CASSETTE_STEP - 0.0005, 0));
      const cassette = new Lump();
      cassette.loft(steps, 10);
      return cassette;
    });
  }
  return group;
}

function frameMesh(k = 1, bikeScale = 1): Lump {
  const f = PALETTE.bike;
  const lump = new Lump();
  const v = (p: readonly number[], x = 0): V3 => at(x, p[0]!, p[1]!);
  const bracket = v(BRACKET);
  const seatTop = v(SEAT_TUBE_TOP);
  const headTop = v(HEAD_TUBE_TOP);
  const headBottom = v(HEAD_TUBE_BOTTOM);
  const T = TUBE_RADIUS;
  // The main triangle: a nearly level top tube, parallel seat and head tubes, the long down tube.
  rod(lump, v(TOP_TUBE_REAR), v(TOP_TUBE_FRONT), T.top * k, f, 5); // top tube
  rod(lump, bracket, v(DOWN_TUBE_FRONT), T.down * k, f, 6); // down tube
  rod(lump, bracket, seatTop, T.seat * k, f, 5); // seat tube
  rod(lump, headBottom, headTop, T.top * 1.15 * k, f, 5); // head tube
  // The steerer shows 2.5 cm above the head tube, then a level stem to the bar clamp.
  rod(lump, headTop, v(STEERER_TOP), T.stay * 1.5 * k, f, 4); // steerer
  rod(lump, v(STEERER_TOP), v(BAR_CLAMP), T.top * 0.8 * k, f, 4); // stem
  // The seatpost continues the seat tube's line up to the saddle rails.
  const postTop: [number, number] = [
    SADDLE_TOP[0] - 0.025,
    SADDLE_TOP[1] - 0.025 / Math.tan(SEAT_ANGLE),
  ];
  rod(lump, seatTop, v(postTop), T.seat * 0.72 * k, f, 5); // seatpost: about 15 cm shows
  for (const x of [-1, 1]) {
    rod(
      lump,
      at(x * 0.015, BRACKET[0], BRACKET[1]),
      at(x * 0.06, REAR_AXLE[0], REAR_AXLE[1]),
      T.stay * k,
      f,
      3,
    ); // chainstay
    rod(
      lump,
      at(x * 0.012, SEAT_TUBE_TOP[0] - 0.03, SEAT_TUBE_TOP[1] + 0.008),
      at(x * 0.06, REAR_AXLE[0], REAR_AXLE[1]),
      T.stay * k,
      f,
      3,
    ); // seat stay
    // Fork blade from the head tube bottom to the front axle.
    rod(
      lump,
      at(x * 0.05, FORK_CROWN_Y, FORK_CROWN_Z),
      at(x * 0.055, FRONT_AXLE[0], FRONT_AXLE[1]),
      T.fork * k,
      f,
      3,
    );
  }
  // Flattened aero tops across the clamp: 3.2 cm front to back, 1.6 cm tall.
  lump.loft(
    tubeRings(
      at(-BAR_HALF_WIDTH, BAR_CLAMP[0], BAR_CLAMP[1]),
      at(BAR_HALF_WIDTH, BAR_CLAMP[0], BAR_CLAMP[1]),
      [
        { t: 0, r: [(TOPS_SECTION[0] / 2) * k, (TOPS_SECTION[1] / 2) * k], color: TAPE },
        { t: 1, r: [(TOPS_SECTION[0] / 2) * k, (TOPS_SECTION[1] / 2) * k], color: TAPE },
      ],
      { start: 'dome', end: 'dome' },
    ),
    8,
  );
  for (const side of [-1, 1]) {
    // One smooth loft along the bend and the drop tail.
    const pts = BAR.points;
    const rings: Ring[] = pts.map(([y, z, half], i) => {
      const next = pts[Math.min(pts.length - 1, i + 1)]!;
      const prev = pts[Math.max(0, i - 1)]!;
      const dy = next[0] - prev[0];
      const dz = next[1] - prev[1];
      const len = Math.hypot(dy, dz) || 1;
      const r = 0.0125 * k;
      // The ring lies across the bar: u along x, v perpendicular in the side plane.
      return {
        c: at(side * half, y, z),
        u: at(r, 0, 0),
        v: at(0, (dz / len) * r, (-dy / len) * r),
        color: TAPE,
      };
    });
    lump.loft(rings, 6);
    // One low hood body: dimensions do not grow with the frame's tube thickness.
    const x0 = side * BAR_HALF_WIDTH;
    const x1 = side * (BAR_HALF_WIDTH - HOOD_TOE_IN);
    const zf = (f: number): number => BAR_CLAMP[1] - f;
    lump.loft(
      [
        [0, 0.003, 0, 0],
        [0, 0.003, 0.014, 0.016],
        [0.18, 0.006, 0.019, 0.019],
        [0.8, 0.0095, 0.02, 0.0225],
        [1, 0.0095, 0.017, 0.0225],
        [1, 0.0095, 0, 0],
      ].map(([t, y, w, h]) => ({
        c: at(lerp(x0, x1, t!), BAR_CLAMP[0] + y!, zf(t! * HOOD_LENGTH)),
        u: at(w!, 0, 0),
        v: at(0, h!, 0),
        color: PALETTE.bike,
      })),
      8,
    );
    // Slim blade bows ahead of the drop then hooks back at its lower tip.
    lump.loft(
      [
        [0, HOOD_LENGTH, 0.004, 0.007],
        [0.5, BAR_REACH + 0.01, 0.0035, 0.006],
        [1, HOOD_LENGTH - 0.018, 0.003, 0.005],
        [1.03, HOOD_LENGTH - 0.021, 0, 0],
      ].map(([t, reach, w, depth]) => ({
        c: at(x1, BAR_CLAMP[0] - 0.015 - t! * LEVER_LENGTH, zf(reach!)),
        u: at(w!, 0, 0),
        v: at(0, 0, depth!),
        color: 0x16151a,
      })),
      6,
    );
  }
  // Road saddle: broad sitting platform at the rear, a long narrow nose toward -z.
  const outline = [
    [-0.0606217783, 0.11],
    [-0.0606217783, 0.035],
    [-0.022, -0.055],
    [-0.018, -0.15],
    [0.018, -0.15],
    [0.022, -0.055],
    [0.0606217783, 0.035],
    [0.0606217783, 0.11],
  ];
  const point = (i: number, y: number): V3 => [
    outline[i]![0]! * k,
    y,
    SADDLE_CENTER[1] + outline[i]![1]! / bikeScale,
  ];
  const color = shade(PALETTE.bike, 1.1);
  for (let i = 0; i < outline.length; i++) {
    const j = (i + 1) % outline.length;
    const top = SADDLE_TOP[0],
      bottom = top - 0.028;
    lump.patch(
      [
        [point(i, top), point(j, top)],
        [at(0, top, SADDLE_CENTER[1]), at(0, top, SADDLE_CENTER[1])],
      ],
      () => color,
      [0, 1, 0],
    );
    lump.patch(
      [
        [point(i, bottom), point(j, bottom)],
        [point(i, top), point(j, top)],
      ],
      () => color,
      [outline[i]![0]!, 0, outline[i]![1]!],
    );
    lump.patch(
      [
        [point(i, bottom), point(j, bottom)],
        [at(0, bottom, SADDLE_CENTER[1]), at(0, bottom, SADDLE_CENTER[1])],
      ],
      () => color,
      [0, -1, 0],
    );
  }
  return lump;
}

/**
 * The bike of the far rider (`riderFar.ts`), in the bike's own space: the same frame, bars, saddle
 * and wheels at the same places and sizes, as three-sided tubes and ten-sided wheels, without the
 * hoods (the hands cover them), the saddle (the rider sits on it), the spokes or the drivetrain.
 */
export function farBikeLump(rig: RoundRig): Lump {
  const k = rig.tube;
  const f = PALETTE.bike;
  const lump = new Lump();
  const v = (p: readonly number[], x = 0): V3 => at(x, p[0]!, p[1]!);
  const bracket = v(BRACKET);
  const T = TUBE_RADIUS;
  rod(lump, v(TOP_TUBE_REAR), v(TOP_TUBE_FRONT), T.top * k, f, 3);
  rod(lump, bracket, v(DOWN_TUBE_FRONT), T.down * k, f, 4);
  // The seat tube and the post above it are one line to the saddle.
  rod(
    lump,
    bracket,
    at(0, SADDLE_TOP[0] - 0.025, SADDLE_TOP[1] - 0.025 / Math.tan(SEAT_ANGLE)),
    T.seat * k,
    f,
    3,
  );
  rod(lump, v(HEAD_TUBE_BOTTOM), v(STEERER_TOP), T.top * 1.15 * k, f, 3);
  rod(lump, v(STEERER_TOP), v(BAR_CLAMP), T.top * 0.8 * k, f, 3);
  for (const x of [-1, 1]) {
    const axle = at(x * 0.06, REAR_AXLE[0], REAR_AXLE[1]);
    rod(lump, at(x * 0.015, BRACKET[0], BRACKET[1]), axle, T.stay * k, f, 3);
    rod(
      lump,
      at(x * 0.012, SEAT_TUBE_TOP[0] - 0.03, SEAT_TUBE_TOP[1] + 0.008),
      axle,
      T.stay * k,
      f,
      3,
    );
    rod(
      lump,
      at(x * 0.05, FORK_CROWN_Y, FORK_CROWN_Z),
      at(x * 0.055, FRONT_AXLE[0], FRONT_AXLE[1]),
      T.fork * k,
      f,
      3,
    );
  }
  // The bar: the tops across the clamp, and each side's bend down to the drop as a few straight runs.
  rod(
    lump,
    at(-BAR_HALF_WIDTH, BAR_CLAMP[0], BAR_CLAMP[1]),
    at(BAR_HALF_WIDTH, BAR_CLAMP[0], BAR_CLAMP[1]),
    (TOPS_SECTION[0] / 2) * k,
    TAPE,
    4,
  );
  const pts = BAR.points;
  const kept = pts.filter((_, i) => i % 3 === 0 || i === pts.length - 1);
  for (const side of [-1, 1]) {
    for (let i = 0; i + 1 < kept.length; i++) {
      const [a, b] = [kept[i]!, kept[i + 1]!];
      rod(lump, at(side * a[2], a[0], a[1]), at(side * b[2], b[0], b[1]), 0.0125 * k, TAPE, 3);
    }
  }
  // The wheels: the deep rim and the tire as one closed band of three edges (the rim's inner edge and
  // the tire's two shoulders), turned about the axle. Round, so they need not turn.
  const tireDepth = TIRE_DEPTH * rig.tire;
  const rimInner = WHEEL_R - tireDepth - RIM_DEPTH;
  const w = 0.0125 * rig.tire;
  for (const axle of [REAR_AXLE, FRONT_AXLE]) {
    const section = (x: number, r: number, color: number): Ring => ({
      c: at(x, axle[0], axle[1]),
      u: at(0, r, 0),
      v: at(0, 0, r),
      color,
    });
    lump.loft(
      [
        section(0, rimInner, RIM_COLOR),
        section(-w, WHEEL_R - 0.004, PALETTE.tire),
        section(w, WHEEL_R - 0.004, PALETTE.tire),
      ],
      FAR_WHEEL_SIDES,
      undefined,
      true,
    );
  }
  return lump;
}

/** How many straight edges a far wheel has around. */
export const FAR_WHEEL_SIDES = 10;

/** The far rider's cranks and chainring, in the crank's own space (it turns with the pedals): two arms and a disc. */
export function farCrankLump(rig: RoundRig): Lump {
  const lump = new Lump();
  const armX = crankArmX(rig.pedalX, rig.shoe);
  for (const [x, length] of [
    [-armX, CRANK],
    [armX, -CRANK],
  ] as const) {
    rod(lump, at(x, 0, 0), at(x, length, 0), 0.0125 * rig.tube, CRANK_COLOR, 3);
  }
  const ring = (x: number, r: number): Ring => ({
    c: at(x, 0, 0),
    u: at(0, r, 0),
    v: at(0, 0, r),
    color: CHAINRING_COLOR,
  });
  // A thin cone either side of the ring's edge: a disc from the left and from the right.
  lump.loft(
    [ring(CHAINRING_X - 0.004, 0), ring(CHAINRING_X, 0.1), ring(CHAINRING_X + 0.004, 0)],
    6,
  );
  return lump;
}

const CRANK_COLOR = 0x2c2c33;
const BB_COLOR = 0x24222a;
const CHAINRING_COLOR = 0x4b4c56;
const CHAIN_COLOR = 0x43444d;
const CALIPER_COLOR = 0x35363d;
const CAGE_COLOR = 0x41434c;

/**
 * Dark crank arms 172.5 mm long, 3.5 cm wide at the spindle tapering to 2.5 at the pedal, 1.5 cm
 * thick, outboard of the frame. Local +y is the angle-0 direction; one arm per side, opposite.
 */
function crankLump(k = 1, armX = 0.07): Lump {
  const lump = new Lump();
  for (const [x, length] of [
    [-armX, CRANK],
    [armX, -CRANK],
  ] as const) {
    lump.loft(
      tubeRings(
        at(x, 0, 0),
        at(x, length, 0),
        [
          { t: 0, r: [0.0175 * k, 0.0075 * k], color: CRANK_COLOR },
          { t: 1, r: [0.0125 * k, 0.0075 * k], color: CRANK_COLOR },
        ],
        { start: 'dome', end: 'dome' },
      ),
      6,
    );
  }
  return lump;
}

/** The fork crown: a solid dark piece across the top of the blades, under the head tube. */
function forkCrownLump(k = 1): Lump {
  const lump = new Lump();
  // Seven oval sections: a raised center, falling shoulders, and rounded blade sockets.
  // Eight sides and two poles retain the original 80-triangle budget.
  const section = (x: number, drop: number, depth: number, height: number): Ring => ({
    c: at(x, FORK_CROWN_Y - drop * k, FORK_CROWN_Z),
    u: at(0, 0, depth * k),
    v: at(0, height * k, 0),
    color: BB_COLOR,
  });
  lump.loft(
    [
      section(-0.05 - 0.006 * k, 0.006, 0, 0),
      section(-0.05, 0.006, 0.012, 0.009),
      section(-0.035, 0.002, 0.018, 0.015),
      section(0, 0, 0.02, CROWN_HEIGHT / 2),
      section(0.035, 0.002, 0.018, 0.015),
      section(0.05, 0.006, 0.012, 0.009),
      section(0.05 + 0.006 * k, 0.006, 0, 0),
    ],
    8,
  );
  return lump;
}

/** The bottom bracket shell: 4.5 cm across and 8.6 cm wide, the frame's junction at the cranks. */
function bracketShellLump(): Lump {
  const lump = new Lump();
  lump.loft(
    tubeRings(
      at(-0.0216, BRACKET[0], BRACKET[1]),
      at(0.0216, BRACKET[0], BRACKET[1]),
      [
        { t: 0, r: 0.0225, color: BB_COLOR },
        { t: 1, r: 0.0225, color: BB_COLOR },
      ],
      { start: 'dome', end: 'dome' },
    ),
    10,
  );
  return lump;
}

/** The bottom bracket spindle, 3 cm across, from one crank arm's inner face to the other's. */
function bracketSpindleLump(innerFace: number): Lump {
  const lump = new Lump();
  lump.loft(
    tubeRings(
      at(-innerFace + 0.01425, BRACKET[0], BRACKET[1]),
      at(innerFace - 0.01425, BRACKET[0], BRACKET[1]),
      [
        { t: 0, r: 0.015, color: CRANK_COLOR },
        { t: 1, r: 0.015, color: CRANK_COLOR },
      ],
      { start: 'dome', end: 'dome' },
    ),
    8,
  );
  return lump;
}

/**
 * The chainring: 0.20 m across on the drive (right) side, turning with the cranks: a lighter outer
 * tooth band, a dark web and a five-armed spider.
 */
function chainringLump(): Lump {
  const lump = new Lump();
  const x0 = CHAINRING_X - 0.003;
  const x1 = CHAINRING_X + 0.003;
  const ring = (x: number, r: number, color: number): Ring => ({
    c: at(x, 0, 0),
    u: at(0, r, 0),
    v: at(0, 0, r),
    color,
  });
  const band = 0x72747e;
  // The tooth band: a closed ring section between r 0.082 and 0.10.
  lump.loft(
    [ring(x0, 0.082, band), ring(x0, 0.1, band), ring(x1, 0.1, band), ring(x1, 0.082, band)],
    20,
    undefined,
    true,
  );
  // The spider: five arms from a small hub out to the band.
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2 + 0.3;
    rod(
      lump,
      at(CHAINRING_X, 0.012 * Math.cos(a), 0.012 * Math.sin(a)),
      at(CHAINRING_X, 0.086 * Math.cos(a), 0.086 * Math.sin(a)),
      0.007,
      CHAINRING_COLOR,
      4,
    );
  }
  lump.loft(
    [
      ring(x0, 0, CHAINRING_COLOR),
      ring(x0, 0.022, CHAINRING_COLOR),
      ring(x1, 0.022, CHAINRING_COLOR),
      ring(x1, 0, CHAINRING_COLOR),
    ],
    8,
  );
  return lump;
}

/** The chain: thin dark runs along its S-path from the chainring, over the cog, through the cage and back. */
function chainLump(): Lump {
  const lump = new Lump();
  const path = CHAIN_PATH.slice(0, -1);
  const rings: Ring[] = path.map((p, i) => {
    const before = path[(i + path.length - 1) % path.length]!;
    const after = path[(i + 1) % path.length]!;
    const dy = after[0] - before[0],
      dz = after[1] - before[1];
    const length = Math.hypot(dy, dz);
    return {
      c: at(p[2], p[0], p[1]),
      u: at(0.0035, 0, 0),
      v: at(0, (-dz / length) * 0.0035, (dy / length) * 0.0035),
      color: CHAIN_COLOR,
    };
  });
  // Shared closed joints, triangular section: 16 spans × 6 = 96 triangles (formerly 88).
  lump.loft(rings, 3, undefined, true);
  return lump;
}

/**
 * The rear derailleur: a body bolted under the axle on its hanger, a cage plate joining two jockey
 * pulleys (small 4 cm discs), in a dark gray one step lighter than the frame.
 */
function derailleurLump(): Lump {
  const lump = new Lump();
  const [ay, az] = REAR_AXLE;
  const [uy, uz] = UPPER_PULLEY;
  const [ly, lz] = LOWER_PULLEY;
  const x = COG_X + 0.011;
  // Outboard of the entire stack, with a hanger from the dropout to the body.
  lump.loft(blobRings(DERAILLEUR_BODY, [0.011, 0.018, 0.016], 2, CALIPER_COLOR), 8);
  rod(lump, at(0.069, ay - 0.003, az), DERAILLEUR_BODY, 0.005, CAGE_COLOR, 4);
  // The cage plate joining the pulleys.
  rod(lump, at(x, uy, uz), at(x, ly, lz), 0.005, CAGE_COLOR, 4);
  rod(lump, DERAILLEUR_BODY, at(x, uy, uz), 0.005, CAGE_COLOR, 4);
  for (const [y, z] of [UPPER_PULLEY, LOWER_PULLEY]) {
    const disc = (dx: number, r: number): Ring => ({
      c: at(COG_X + dx, y, z),
      u: at(0, r, 0),
      v: at(0, 0, r),
      color: CAGE_COLOR,
    });
    lump.loft([disc(-0.004, 0), disc(-0.004, PULLEY_R), disc(0.004, PULLEY_R), disc(0.004, 0)], 8);
  }
  return lump;
}

/** A small dark caliper block, about 6 x 3 x 3 cm, long side up. */
function caliperLump(center: V3): Lump {
  const lump = new Lump();
  lump.loft(blobRings(center, [0.016, 0.03, 0.016], 3, CALIPER_COLOR), 8);
  return lump;
}

/** The pedal: a dark 9 x 6 x 1.5 cm block under the ball of the foot, and its spindle in from the crank. */
function pedalLump(scale: number): Lump {
  const lump = new Lump();
  lump.loft(
    blobRings(at(0, 0, 0), [0.03 * scale, 0.0075 * scale, 0.045 * scale], 4, CRANK_COLOR),
    8,
  );
  return lump;
}

function spindleLump(side: number, length: number): Lump {
  const lump = new Lump();
  rod(lump, at(-side * length, 0, 0), at(0, 0, 0), 0.008, CRANK_COLOR, 5);
  return lump;
}

// ---------------------------------------------------------------- the rider

const SOCK_R = 0.034;
/** The sleeve's radius: no more than 8.5 cm across. */
export const SLEEVE_RADIUS = 0.055;

/**
 * The rider's own parts at life size, in meters, before the Arcade dial's `rigFor` factors: the
 * roadside people are built from these so a person and a rider read as one cast.
 */
export const LIFE = {
  /** The skull and jaw (the egg in `headLump`), without a helmet. */
  head: { height: 0.23, width: 0.155, depth: 0.19 },
  /** The hand's radius: a sphere about 9 cm across. */
  hand: 0.045,
  /** A road shoe: 28 cm long and 10 cm across the ball, 7 cm from sole to top. */
  shoe: { length: 0.28, width: 0.1, height: 0.07 },
};

/** Shading falloff: how dark a shade factor goes, flattened as the style rises. */
const fall = (f: number, style: number): number => 1 - (1 - f) * (1 - 0.5 * style);

/**
 * The torso's cross-sections along a curved spine, bottom to top: y up the lumbar axis,
 * half-width, half-depth, the center's z, and how far the spine has rolled forward toward
 * horizontal (degrees). Lumbar section about 33 degrees above horizontal, rounding over to nearly
 * flat across the upper back. A compact pelvis tapers into the thighs below a narrow waist
 * and broader shoulders. Rounded ovals throughout.
 */
const TORSO: readonly [number, number, number, number, number][] = [
  [-0.03, 0.132, 0.108, 0.004, 0],
  [0.0, 0.15, 0.12, 0.004, 0],
  [0.04, 0.146, 0.108, -0.002, 1],
  [0.12, 0.14, 0.089, -0.008, 2],
  [0.2, 0.135, 0.092, -0.012, 3],
  [0.36, 0.16, 0.113, -0.048, 13],
  [0.48, 0.212, 0.095, -0.095, 20],
];

function torsoAxes(y: number, rig: RoundRig): { rx: number; rz: number; cz: number } {
  const f = chunkAt(y, rig);
  for (let i = 0; i + 1 < TORSO.length; i++) {
    const a = TORSO[i]!;
    const b = TORSO[i + 1]!;
    if (y <= b[0]) {
      const t = (y - a[0]) / (b[0] - a[0]);
      return {
        rx: (a[1] + (b[1] - a[1]) * t) * f.x,
        rz: (a[2] + (b[2] - a[2]) * t) * f.z,
        cz: a[3] + (b[3] - a[3]) * t,
      };
    }
  }
  const last = TORSO[TORSO.length - 1]!;
  return { rx: last[1] * f.x, rz: last[2] * f.z, cz: last[3] };
}

/** Chest and shoulders grow with the style by `chunk`; the pelvis only a little. */
function chunkAt(y: number, rig: RoundRig): { x: number; z: number } {
  return y < 0.15 ? { x: rig.pelvis, z: rig.pelvis } : { x: rig.chunkX, z: rig.chunkZ };
}

/**
 * How much of a part to draw: `sides` around, and every `step`th station along it (the first and last
 * always stay). The riders use the full detail; a person on the roadside, seen from further off, a
 * thinner copy of the same shape.
 */
export interface Detail {
  sides?: number;
  step?: number;
  /** Every nth station of a head's hair shell (the skull keeps its own `step`). */
  hairStep?: number;
  /** The jersey's pocket band: riders only. */
  band?: boolean;
  /** A head without its small features or hair shell (a far person): the same shape and colors. */
  plain?: boolean;
  /** Joint balls and hands as the thinnest solids. */
  coarse?: boolean;
  /** When thinning by `step`, keep the rings either side of a change of color: cuffs and sock tops stay crisp. */
  hems?: boolean;
}

const thin = (rings: Ring[], d: Detail): Ring[] => {
  const step = d.step ?? 1;
  if (step <= 1) return rings;
  // A hem is two rings close together, one in each color: with `hems` both stay, or the color
  // would blend across the whole stretch to the next ring kept.
  const hem = (i: number): boolean =>
    d.hems === true &&
    ((i > 0 && rings[i]!.color !== rings[i - 1]!.color) ||
      (i + 1 < rings.length && rings[i]!.color !== rings[i + 1]!.color));
  return rings.filter((_, i) => i % step === 0 || i === rings.length - 1 || hem(i));
};

/** The body (torso, three-pocket band, neck): one mesh in torso space, no limbs or head. */
/** Helmet is the existing secondary kit color; keep its hue in a pale cloth accent. */
export function kitAccent(kit: Kit): number {
  return new Color()
    .setHex(kit.helmet, SRGBColorSpace)
    .lerp(new Color().setHex(kit.jersey, SRGBColorSpace), 0.35)
    .lerp(new Color().setHex(0xffffff, SRGBColorSpace), 0.6)
    .getHex(SRGBColorSpace);
}

export function bodyLump(kit: Kit, rig: RoundRig, d: Detail = {}): Lump {
  const lump = new Lump();
  const skin = rig.skin;
  const jersey = kit.jersey;
  const side = kitAccent(kit);
  const back = (a: number): number =>
    Math.sin(a) > 0.3 ? shade(jersey, fall(0.96, rig.style)) : jersey;
  const ring = (
    y: number,
    rx: number,
    rz: number,
    cz: number,
    color: Ring['color'],
    roll = 0,
    cleft = 0,
  ): Ring => {
    // The ring lies square to the curved spine: its depth axis tilts with the roll.
    const t = (roll * Math.PI) / 180;
    const depth = rz * chunkAt(y, rig).z;
    return {
      c: at(0, y > 0 ? y * rig.torsoLen : y, cz * (y > 0 ? rig.torsoLen : 1)),
      u: at(rx * chunkAt(y, rig).x, 0, 0),
      v: at(0, depth * Math.sin(t), depth * Math.cos(t)),
      color,
      // The seat: a soft cleft down the middle of the back, so the rump is two lobes.
      ...(cleft > 0
        ? {
            shape: (a: number): readonly [number, number] => {
              const back = Math.exp(-(((a - Math.PI / 2) / 0.3) ** 2));
              return [Math.cos(a), Math.sin(a) * (1 - cleft * back)];
            },
          }
        : {}),
    };
  };
  const T = TORSO;
  lump.loft(
    thin(
      [
        ring(-0.05, 0, 0, -0.006, kit.shorts),
        ring(-0.047, 0.07, 0.05, -0.008, kit.shorts),
        ring(-0.039, 0.108, 0.065, -0.012, kit.shorts),
        // The hem follows the body: snug, just above the widest part of the rump, dipping a little at
        // the center back. (Toy: a stripe in the helmet color along it, to read at distance.)
        ring(T[0]![0], T[0]![1], T[0]![2], T[0]![3], kit.shorts, 0, 0.3),
        ring(T[1]![0], T[1]![1], T[1]![2], T[1]![3], kit.shorts, 0, 0.34),
        // Two rings in one place, shorts then jersey: a hard hem all the way round. (One ring painted
        // part jersey, part shorts blended across its neighbors' triangles into a ragged sawtooth.)
        ring(T[2]![0], T[2]![1], T[2]![2], T[2]![3], kit.shorts, T[2]![4], 0.3),
        ring(T[2]![0], T[2]![1], T[2]![2], T[2]![3], jersey, T[2]![4], 0.3),
        ring(0.07, 0.143, 0.103, -0.01, jersey, 1.5),
        ring(T[3]![0], T[3]![1], T[3]![2], T[3]![3], () => jersey, T[3]![4]),
        ring(T[4]![0], T[4]![1], T[4]![2], T[4]![3], () => jersey, T[4]![4]),
        ring(T[5]![0], T[5]![1], T[5]![2], T[5]![3], (a) => back(a), T[5]![4]),
        ring(T[6]![0], T[6]![1], T[6]![2], T[6]![3], back, T[6]![4]),
        // The trapezius slopes from the shoulder in to the neck: no shelf.
        ring(0.495, 0.15, 0.075, -0.106, back, 28),
        ring(0.512, 0.095, 0.055, -0.113, back, 36),
        ring(0.525, 0, 0, -0.117, back, 40),
      ],
      d,
    ),
    d.sides ?? 12,
  );

  // A narrow cloth insert on each flank, following the rolled torso surface.
  // Separate colored faces keep the seam crisp instead of bleeding over the whole jersey.
  for (const sign of [-1, 1]) {
    lump.patch(
      T.slice(3, 7).map(([y, rx, rz, cz, roll]) => {
        const f = chunkAt(y, rig),
          t = (roll * Math.PI) / 180;
        return [-0.32, 0, 0.32].map((a) =>
          at(
            sign * (rx * f.x * Math.cos(a) + 0.003),
            y * rig.torsoLen + rz * f.z * Math.sin(a) * Math.sin(t),
            cz * rig.torsoLen + rz * f.z * Math.sin(a) * Math.cos(t),
          ),
        );
      }),
      () => side,
      [sign, 0, 0],
    );
  }

  // Full front zip follows the same rolled cross sections as the jersey.
  lump.patch(
    T.slice(3).map(([y, , rz, cz, roll]) => {
      const f = chunkAt(y, rig),
        t = (roll * Math.PI) / 180;
      return [-0.0025, 0.0025].map((x) =>
        at(
          x,
          y * rig.torsoLen - rz * f.z * Math.sin(t),
          cz * rig.torsoLen - rz * f.z * Math.cos(t) - 0.001,
        ),
      );
    }),
    () => shade(jersey, 0.35),
    [0, 0, -1],
  );
  // Low collar wraps the base of the exposed neck.
  lump.loft(
    tubeRings(at(0, 0.5 * rig.torsoLen, HEAD_Z), at(0, 0.515 * rig.torsoLen, HEAD_Z), [
      { t: 0, r: [0.069, 0.073], color: jersey },
      { t: 1, r: [0.066, 0.07], color: jersey },
    ]),
    d.sides === undefined ? 8 : 4,
  );

  // The classic three-pocket band across the low back: three equal upright pockets sharing a
  // seam, a top edge line, darker than the jersey, lying flat on the cloth. The seams and the
  // top edge are dark enough to read from the chase camera at 540 lines.
  const cols = [-0.84, -0.3, -0.21, 0.21, 0.3, 0.84];
  // Taller at toy so the three pockets read at chase distance (the rows are in torso-table units).
  const rows =
    rig.style > 0
      ? [0.07, 0.07 + 0.2 * (1 + 0.6 * rig.style), 0.07 + 0.2 * (1 + 0.6 * rig.style) + 0.02]
      : [0.075, 0.2, 0.22];
  const grid: V3[][] = rows.map((y) => {
    const { rx, rz, cz } = torsoAxes(y, rig);
    return cols.map((u) => {
      // Along the back's curve: an ellipse, a hair inside the 10-sided rings, the band raised.
      const x = u * 0.9 * rx;
      const z = cz * rig.torsoLen + rz * 0.985 * Math.sqrt(1 - (x / rx) ** 2);
      return at(x, y * rig.torsoLen, z + 0.007);
    });
  });
  const pocket = shade(jersey, fall(0.62, rig.style));
  const seam = shade(jersey, fall(0.14, rig.style));
  if (d.band !== false) lump.patch(grid, (r, c) => (r === 1 || c === 1 || c === 3 ? seam : pocket));

  // Neck: from inside the torso up to the head's pivot (shorter as the head grows).
  lump.loft(
    thin(
      tubeRings(at(0, 0.4 * rig.torsoLen, -0.075), at(0, rig.headPivot, HEAD_Z), [
        { t: 0, r: [0.068 * rig.limb, 0.072 * rig.limb], color: skin },
        { t: 0.5, r: [0.062 * rig.limb, 0.066 * rig.limb], color: skin },
        { t: 1, r: [0.054 * rig.limb, 0.056 * rig.limb], color: skin },
      ]),
      d,
    ),
    d.sides ?? 10,
  );
  return lump;
}

/** The head: skull, ears, slim jaw, nose, wrap sunglasses, a compact helmet on the skull. Level frame, -z is the face. */
/** Hair on a bare head: its color, and a cap's color if one is worn (a shell the same shape, with a brim). */
export interface HeadHair {
  color: number;
  cap?: number;
  /** Smiling (a cheering or clapping person) rather than a plain mouth. */
  smile?: boolean;
}

/** How far the hair or cap stands off the skull, metres. */
const HAIR_THICKNESS = 0.018;

export function headLump(kit: Kit, rig: RoundRig, d: Detail = {}, hair?: HeadHair): Lump {
  const lump = new Lump();
  const skin = rig.skin;
  // Skull and jaw are one continuous egg, 23 cm tall, 15.5 wide and 19 deep: widest at the
  // cranium, tapering smoothly to a single rounded chin, no crease between jaw and skull.
  const profile: [number, number, number, number][] = [
    [0.115, 0, 0, 0],
    [0.095, 0.055, 0.066, 0],
    [0.06, 0.073, 0.09, 0],
    [0.02, 0.0775, 0.095, 0],
    [-0.02, 0.075, 0.092, -0.002],
    [-0.055, 0.064, 0.08, -0.01],
    [-0.085, 0.05, 0.064, -0.018],
    [-0.105, 0.034, 0.041, -0.025],
    [-0.115, 0, 0, -0.028],
  ];
  const look = hair ? undefined : rig.appearance;
  const hairColor = hair?.cap ?? hair?.color ?? look?.hair ?? HAIR;
  const hairOrSkin = (y: number) => (a: number) =>
    look?.beard && y < -0.055 && Math.sin(a) < 0.35
      ? hairColor
      : look?.hairShape !== 'none' && y > -0.04 && Math.sin(a) > 0.45
        ? hairColor
        : skin;
  lump.loft(
    thin(
      profile.map(([y, rx, rz, cz], i) => ({
        c: at(0, d.plain && i === 6 ? -0.105 : y, d.plain && i === 6 ? -0.025 : cz),
        u: at(d.plain && i === 6 ? 0.034 : rx, 0, 0),
        v: at(0, 0, d.plain && i === 6 ? 0.041 : rz),
        color: hairOrSkin(y),
      })),
      d,
    ),
    d.sides ?? 8,
  );
  if (look?.hairShape === 'bun' || d.plain) {
    // Fixed far topology for FarPack: tuck unused bun vertices completely inside the skull.
    // Keep the same nondegenerate rings so Lump retains identical indices for every look.
    const z = look?.hairShape === 'bun' ? 0.12 : 0;
    lump.loft(blobRings(at(0, -0.015, z), [0.034, 0.035, 0.045], 2, hairColor), 6);
  }
  if (hair && !d.plain) {
    // The hair (or the cap) is the head's own rings stood off the skull: a shell over the crown and
    // the back, drawn into the skin at the face so it ends in a hairline, not a wig.
    const rows = hair.cap === undefined ? profile.slice(0, 6) : profile.slice(0, 4);
    const t = HAIR_THICKNESS;
    const shellRings = rows.map(([y, rx, rz, cz], i) => {
      const last = i === rows.length - 1;
      // Where the shell stands off: all round for a cap, the crown and back for hair (the face is bare).
      // The crown rows wrap all round (the fringe sits above the brow); the lower rows stay at the back.
      const stand = (a: number): number =>
        hair.cap !== undefined || i <= 1
          ? 1
          : Math.min(1, Math.max(0, (Math.sin(a) + 0.2) / 0.5)) * (last ? 0.6 : 1);
      return {
        c: at(0, y + (i === 0 ? t : 0), cz),
        u: at(rx, 0, 0),
        v: at(0, 0, rz),
        color: (a: number) =>
          hair.cap !== undefined ? hair.cap : stand(a) > 0.05 ? hair.color : skin,
        shape: (a: number): readonly [number, number] => {
          const k = i === 0 ? 0 : stand(a) * t;
          return [
            Math.cos(a) * (1 + k / Math.max(rx, 1e-4)),
            Math.sin(a) * (1 + k / Math.max(rz, 1e-4)),
          ];
        },
      };
    });
    // A thinner shell keeps the crown, the hairline and the nape rows: it drops the one in between.
    lump.loft(
      d.hairStep ? shellRings.filter((_, i) => i !== 4) : thin(shellRings, d),
      d.sides ?? 8,
    );
    if (hair.cap !== undefined) {
      // The brim: a short curved peak over the brow, toward the face (-z).
      const y = 0.055;
      const grid = [
        [at(-0.075, y, -0.085), at(0, y + 0.004, -0.098), at(0.075, y, -0.085)],
        [at(-0.09, y - 0.012, -0.15), at(0, y - 0.018, -0.175), at(0.09, y - 0.012, -0.15)],
      ];
      // Both faces: it is a thin plate, seen from above and from below.
      lump.patch(grid, () => hair.cap!, [0, 1, 0]);
      lump.patch(grid, () => hair.cap!, [0, -1, 0]);
    }
  }
  if (!d.plain) {
    // A wedge of a nose (a clearer one on a bare head, where no glasses cover it), and the mouth.
    const bare = hair !== undefined;
    lump.loft(
      tubeRings(
        at(0, bare ? 0.012 : -0.008, bare ? -0.093 : -0.088),
        at(0, bare ? -0.04 : -0.045, bare ? -0.116 : -0.106),
        [
          { t: 0, r: bare ? 0.009 : 0.011, color: skin },
          // The tip is a shade darker: from the front it is the nose, not a smooth cheek.
          { t: 1, r: bare ? 0.015 : 0.0105, color: shade(skin, 0.74) },
        ],
        { end: true },
      ),
      bare ? 5 : 4,
    );
    if (bare && hair.smile) {
      // A smile: a thin dark curve, the corners lifted.
      const my = -0.07;
      const row = (dy: number): V3[] =>
        [-0.032, -0.016, 0, 0.016, 0.032].map((x): V3 =>
          at(x, my + dy + 0.011 * (x / 0.032) ** 2, -0.088),
        );
      lump.patch([row(-0.0025), row(0.0025)], () => 0x8c3a30, [0, 0, -1]);
    } else {
      // The mouth: a dark line across the face, wide enough to read at a distance.
      lump.loft(blobRings(at(0, -0.072, -0.082), [0.024, 0.003, 0.004], 2, 0x4a1f1a), 4);
    }
    if (bare) {
      // No glasses on a bare head: a brow facet over each eye, and the eyes a little larger.
      for (const x of [-1, 1]) {
        lump.loft(
          tubeRings(
            at(x * 0.012, 0.052, -0.095),
            at(x * 0.05, 0.05, -0.088),
            [
              { t: 0, r: 0.005, color: 0x2a2018 },
              { t: 1, r: 0.005, color: 0x2a2018 },
            ],
            { end: true },
          ),
          4,
        );
        lump.loft(blobRings(at(x * 0.03, 0.028, -0.092), [0.014, 0.01, 0.006], 2, 0x2a2018), 5);
      }
    }
    // Ears: their top at the brow's height, as on a real head (ear top about 4 cm, middle 1 cm).
    for (const x of [-1, 1]) {
      lump.loft(
        blobRings(at(x * 0.0775, HELMET.ear.mid, HELMET.ear.z), [0.01, 0.026, 0.02], 2, skin),
        5,
      );
    }
  }
  return lump;
}

/**
 * The helmet's key numbers in the head's frame (meters; -z is the face): the head's own landmarks
 * (ear top and middle, brow, glasses' top edge, skull top), the rim's front and rear points and
 * its height along the head, and the vent strips (length, the angle around the lengthwise section
 * where each runs, in degrees from the right with 90 on top, and where each starts).
 */
const RIM: readonly (readonly [number, number])[] = [
  [-0.095, 0.0605],
  [-0.07, 0.0585],
  [-0.035, 0.05],
  [0.012, 0.038],
  [0.05, 0.034],
  [0.09, 0.028],
  [0.125, 0.022],
  [0.15, 0.02],
  [0.175, 0.02],
];
/** The rim's height at z: down from the brow over the ear to the nape, a straight run at the tail. */
const rimAt = (z: number): number => {
  if (z <= RIM[0]![0]) return RIM[0]![1];
  for (let i = 0; i + 1 < RIM.length; i++) {
    const [z0, y0] = RIM[i]!;
    const [z1, y1] = RIM[i + 1]!;
    if (z <= z1) return y0 + ((y1 - y0) * (z - z0)) / (z1 - z0);
  }
  return RIM[RIM.length - 1]![1];
};

/** Compact, rounded road shell: equal front/rear arcs and a crown enclosing the skull. */
const SHELL: readonly (readonly [number, number, number])[] = (() => {
  const widest = 0.005; // z of the widest point
  const front = 0.12; // the front arc's length
  const rear = 0.12; // the rear arc's length
  const half = 0.098;
  const crown = (z: number): number => {
    const arc = Math.sqrt(Math.max(0, 1 - ((z - widest) / 0.12) ** 2));
    return Math.max(rimAt(z) + 0.008, z < widest ? 0.145 * arc : 0.02 + 0.125 * arc);
  };
  const along = [0.995, 0.97, 0.92, 0.85, 0.75, 0.6, 0.4, 0.2, 0];
  const out: [number, number, number][] = [];
  for (const u of along) {
    const z = widest - front * u;
    out.push([z, crown(z), half * Math.sqrt(1 - u * u)]);
  }
  for (const u of [0.2, 0.4, 0.6, 0.75, 0.85, 0.92, 0.97, 0.995]) {
    const z = widest + rear * u;
    out.push([z, crown(z), half * Math.sqrt(1 - u * u)]);
  }
  return out;
})();
const shellAt = (z: number): { top: number; rx: number } => {
  const first = SHELL[0]!;
  if (z <= first[0]) return { top: first[1], rx: first[2] };
  for (let i = 0; i + 1 < SHELL.length; i++) {
    const a = SHELL[i]!;
    const b = SHELL[i + 1]!;
    if (z <= b[0]) {
      const t = (z - a[0]) / (b[0] - a[0]);
      return { top: a[1] + (b[1] - a[1]) * t, rx: a[2] + (b[2] - a[2]) * t };
    }
  }
  const last = SHELL[SHELL.length - 1]!;
  return { top: last[1], rx: last[2] };
};

/** Five longitudinal recessed channels, shared by the near and far shell builders. */
const VENTS = [18, 54, 90, 126, 162].map((angle) => ({ angle, z0: -0.09, z1: 0.105 }));

export const HELMET = {
  ear: { top: 0.038, mid: 0.012, z: 0.012 },
  brow: 0.05,
  mouth: -0.072,
  glassesTop: 0.056,
  skullTop: 0.115,
  front: { y: 0.0605, z: -0.115 },
  rear: { y: 0.02, z: 0.125 },
  rimAt,
  strapWidth: 0.007,
  vents: VENTS,
};

const HELMET_DARK = 0x14141a;

/** Rounded road helmet with a dark lower rim and five recessed longitudinal vents. */
export function helmetLump(
  kit: Pick<Kit, 'helmet'>,
  sides = 20,
  step = 1,
  vents = step <= 1,
): Lump {
  const lump = new Lump();
  // Paired lip and floor vertices give five real recessed channels, not floating ink strips.
  const channels = VENTS.map((v) => v.angle);
  const angles =
    step > 1
      ? [0, 18, 36, 54, 72, 90, 108, 126, 144, 162, 180, 240, 270, 300]
      : [0, ...channels.flatMap((a) => [a - 6, a - 3, a + 3, a + 6]), 180, 210, 240, 270, 300, 330];
  const grooved = vents;
  if (grooved) sides = angles.length;
  const angleAt = (a: number): number =>
    grooved ? (angles[Math.round((a * sides) / (2 * Math.PI)) % sides]! * Math.PI) / 180 : a;
  const groove = (a: number, z: number): boolean =>
    grooved &&
    z > -0.09 &&
    z < 0.105 &&
    channels.some((c) => Math.abs((angleAt(a) * 180) / Math.PI - c) < 3.1);

  const lip = 0.004; // the dark underside below the rim: a thin line
  const section = (z: number, top: number, rx: number, scale = 1): Ring => {
    const rim = rimAt(z);
    const height = top - rim;
    // Centered a third of the way up, where the dome is widest; the upper half is an ellipse.
    const up = (height * 2) / 3;
    const below = height / 3 + lip;
    const shape = (a: number): readonly [number, number] => {
      const angle = angleAt(a);
      const c = Math.cos(angle),
        sn = Math.sin(angle);
      if (sn >= 0) return [c, sn - (groove(a, z) ? (step > 1 ? 0.014 : 0.008) / up : 0)];
      return [Math.sign(c) * Math.abs(c) ** 0.15, (sn * below) / up];
    };
    return {
      c: at(0, rim + height / 3, z),
      u: at(rx * scale, 0, 0),
      v: at(0, up * scale, 0),
      // The rim band is a fixed 1 cm of height above the rim all the way round, even where the
      // section is a thin slit at the nose and the tail.
      color: (a) =>
        groove(a, z) || height / 3 + shape(a)[1] * up * scale < 0.009 ? HELMET_DARK : kit.helmet,
      shape,
    };
  };
  const rings: Ring[] = [];
  // The plan outline is already an arc to a point at each end, so the ends just close on poles.
  const first = SHELL[0]!;
  const last = SHELL[SHELL.length - 1]!;
  rings.push(section(first[0] - 0.0005, first[1], first[2], 0));
  if (grooved && step > 1) {
    // Coarse shell keeps the same five channels; fewer longitudinal bands pay for the ribs.
    for (const z of [-0.095, -0.055, 0.005, 0.065, 0.105]) {
      const { top, rx } = shellAt(z);
      rings.push(section(z, top, rx));
    }
  } else
    SHELL.forEach(([z, top, rx], i) => {
      if (i % step === 0 || i === 8) rings.push(section(z, top, rx));
    });
  rings.push(section(last[0] + 0.0005, last[1], last[2], 0));
  lump.loft(rings, sides);
  return lump;
}

/** Lens and frame colors: a dark shield shading subtly from a cool top to a neutral bottom, and a frame color. */
export const GLASSES_PALETTES = [
  { top: 0x263444, bottom: 0x29262a, frame: 0x14141a },
  { top: 0x223b48, bottom: 0x30292b, frame: 0x14141a },
  { top: 0x303746, bottom: 0x30282c, frame: 0x14141a },
  { top: 0x253d43, bottom: 0x302b2a, frame: 0x14141a },
] as const;

/** The skull's half-width and half-depth at height y (the egg's profile), for hugging it. */
const skullAt = (y: number): { rx: number; rz: number } => {
  const profile = [
    [0.115, 0.0, 0.0],
    [0.095, 0.055, 0.066],
    [0.06, 0.073, 0.09],
    [0.02, 0.0775, 0.095],
    [-0.02, 0.075, 0.092],
    [-0.055, 0.064, 0.08],
  ] as const;
  for (let i = 0; i + 1 < profile.length; i++) {
    const a = profile[i]!;
    const b = profile[i + 1]!;
    if (y >= b[0]) {
      const t = (a[0] - y) / (a[0] - b[0]);
      return { rx: a[1] + (b[1] - a[1]) * t, rz: a[2] + (b[2] - a[2]) * t };
    }
  }
  return { rx: 0.064, rz: 0.08 };
};

/**
 * The glasses: a big one-piece wraparound shield, 14.5 cm across and 6 cm tall at the outer thirds,
 * 4.5 cm over the nose, its top nearly level and its bottom a wide W (down over each cheek, up at
 * the nose and the outer corners). A 6 mm frame bar along the top, a mirror tint shading from a cool
 * top to a warm bottom, thin arms back to the ears. Generic: no logos, no brand shapes.
 */
export function glassesLump(kit: Kit, coarse = false, lens?: number): Lump {
  const lump = new Lump();
  const palette =
    lens === undefined
      ? GLASSES_PALETTES[Math.abs((kit.helmet >> 3) ^ kit.jersey) % GLASSES_PALETTES.length]!
      : LENS_TINTS[lens]!;
  if (coarse)
    return lump.patch(
      [
        [at(-0.079, 0.05, -0.065), at(0, 0.056, -0.102), at(0.079, 0.05, -0.065)],
        [at(-0.079, 0.005, -0.065), at(0, 0.008, -0.102), at(0.079, 0.005, -0.065)],
      ],
      () => shade(palette.top, 0.62),
      [0, 0, -1],
    );
  const mixHex = (a: number, b: number, t: number): number =>
    new Color()
      .setHex(a, SRGBColorSpace)
      .lerp(new Color().setHex(b, SRGBColorSpace), t)
      .getHex(SRGBColorSpace);
  const top = HELMET.glassesTop;
  const bar = 0.006;
  const reach = 64; // degrees each side of the front: wraps to the temples
  const columns = 14;
  // Lens height by distance from the middle: shallow over the nose, deepest over the cheeks.
  const heights: readonly (readonly [number, number])[] = [
    [0, 0.045],
    [0.2, 0.047],
    [0.4, 0.053],
    [0.6, 0.059],
    [0.8, 0.059],
    [1, 0.05],
  ];
  const heightAt = (u: number): number => {
    for (let i = 0; i + 1 < heights.length; i++) {
      const a = heights[i]!;
      const b = heights[i + 1]!;
      if (u <= b[0]) return a[1] + ((b[1] - a[1]) * (u - a[0])) / (b[0] - a[0]);
    }
    return heights[heights.length - 1]![1];
  };
  const lensRows = 10;

  const pointAt = (u: number, y: number): V3 => {
    const theta = (u * reach * Math.PI) / 180;
    const { rx, rz } = skullAt(y);
    return at((rx + 0.009) * Math.sin(theta), y, -(rz + 0.009) * Math.cos(theta));
  };
  // The frame bar along the top: one flat-colored band.
  const bandY = [top, top - bar];
  lump.patch(
    bandY.map((y) =>
      Array.from({ length: columns + 1 }, (_, c) => pointAt((c / columns) * 2 - 1, y)),
    ),
    () => palette.frame,
    [0, 0, -1],
  );
  // The lens: a smooth surface from the bar down to the W-shaped bottom, its tint a three-stop
  // vertex gradient (cool top, a blend through the middle, warm bottom), a little darkened.
  const dark = (hex: number): number => shade(hex, 0.62);
  const stops = [
    dark(palette.top),
    dark(mixHex(palette.top, palette.bottom, 0.5)),
    dark(palette.bottom),
  ];
  const tint = (t: number): number =>
    t < 0.5 ? mixHex(stops[0]!, stops[1]!, t * 2) : mixHex(stops[1]!, stops[2]!, (t - 0.5) * 2);
  const grid: V3[][] = [];
  for (let r = 0; r <= lensRows; r++) {
    grid.push(
      Array.from({ length: columns + 1 }, (_, c) => {
        const u = (c / columns) * 2 - 1;
        const h = heightAt(Math.abs(u));
        return pointAt(u, top - bar - (r / lensRows) * (h - bar));
      }),
    );
  }
  lump.surface(grid, (r) => tint(r / lensRows), [0, 0, -1]);
  // The frame all round the lens, not only along the top: its lower edge (the W) and a bridge over
  // the nose, so from the front it reads as sunglasses and not a coloured band.
  const lower = Array.from({ length: columns + 1 }, (_, c) => {
    const u = (c / columns) * 2 - 1;
    return top - bar - (heightAt(Math.abs(u)) - bar);
  });
  lump.patch(
    [
      lower.map((y, c) => pointAt((c / columns) * 2 - 1, y + 0.006)),
      lower.map((y, c) => pointAt((c / columns) * 2 - 1, y)),
    ],
    () => palette.frame,
    [0, 0, -1],
  );
  const bridgeLow = top - bar - (heightAt(0) - bar);
  lump.patch(
    [-0.03, 0.03].map((u) => [pointAt(u, top - bar), pointAt(u, bridgeLow)]),
    () => palette.frame,
    [0, 0, -1],
  );
  // Thin arms from the lens's outer edge back to the ears.
  for (const x of [-1, 1]) {
    const edge = skullAt(0.035);
    const theta = (reach * Math.PI) / 180;
    rod(
      lump,
      at(x * (edge.rx + 0.009) * Math.sin(theta), 0.035, -(edge.rz + 0.009) * Math.cos(theta)),
      at(x * 0.0785, 0.032, HELMET.ear.z - 0.002),
      0.0025,
      palette.frame,
      4,
    );
  }
  return lump;
}

/**
 * Thin mid-gray straps, 4 mm wide: a front leg from the rim just ahead of the ear and a rear leg
 * just behind it, meeting 1 cm below the lobe, then one strap under the jaw.
 */
function strapsLump(skin: number): Lump {
  const lump = new Lump();
  const r = HELMET.strapWidth / 2;
  // A dark skin tone, not gray: the straps sit on the face instead of reading as lines drawn on it.
  const STRAP_GRAY = shade(skin, 0.12);
  for (const x of [-1, 1]) {
    const meet = at(x * 0.074, -0.024, HELMET.ear.z);
    rod(lump, at(x * 0.097, rimAt(-0.01) - 0.003, -0.012), meet, r, STRAP_GRAY, 4);
    rod(lump, at(x * 0.097, rimAt(0.034) - 0.003, 0.034), meet, r, STRAP_GRAY, 4);
    rod(lump, meet, at(x * 0.04, -0.103, -0.005), r, STRAP_GRAY, 4);
    rod(lump, at(x * 0.04, -0.103, -0.005), at(0, -0.11, -0.022), r, STRAP_GRAY, 4);
  }
  return lump;
}

/** The retention cradle at the nape, a small dark dial under the tail's rim. */
function cradleLump(): Lump {
  const lump = new Lump();
  // A small dark rounded tab under the rim's center: 4 cm wide, 2.5 cm tall.
  lump.loft(blobRings(at(0, 0.013, 0.108), [0.02, 0.0125, 0.012], 4, HELMET_DARK), 12);
  return lump;
}

/** A short sleeve to above the elbow, then skin; a small joint ball at the shoulder, inside the jersey. */
export function upperArmLump(kit: Kit, rig: RoundRig, d: Detail = {}): Lump {
  const lump = new Lump();
  const L = lerp(1, 1 + 2 * (RACER_STYLE.arm - 1), rig.style);
  const R = LIMB_RADIUS;
  lump.loft(
    thin(
      tubeRings(
        at(0, 0, 0),
        at(0, -UPPER_ARM, 0),
        [
          { t: 0, r: SLEEVE_RADIUS * L, color: kit.jersey },
          { t: 0.3, r: SLEEVE_RADIUS * L, color: kit.jersey },
          {
            t: RACER_STYLE.sleeveFraction - 0.1,
            r: (SLEEVE_RADIUS - 0.003) * L,
            color: kit.jersey,
          },
          {
            t: RACER_STYLE.sleeveFraction - 0.1,
            r: (SLEEVE_RADIUS - 0.003) * L,
            color: kitAccent(kit),
          },
          {
            t: RACER_STYLE.sleeveFraction,
            r: (R.upperArm - 0.002) * L,
            color: kitAccent(kit),
          },
          { t: RACER_STYLE.sleeveFraction, r: (R.upperArm - 0.002) * L, color: rig.skin },
          { t: 1, r: (R.upperArm - 0.005) * L, color: rig.skin },
        ],
        { start: 'dome' },
      ),
      d,
    ),
    d.sides ?? 8,
  );
  return lump;
}

/** An elbow ball, a forearm tapering to the wrist, and a smooth ball of a hand over the hood. */
export function forearmLump(rig: RoundRig, d: Detail = {}, openHand: -1 | 0 | 1 = 0): Lump {
  const lump = new Lump();
  const L = lerp(1, 1 + 2 * (RACER_STYLE.arm - 1), rig.style);
  const R = LIMB_RADIUS;
  ball(lump, at(0, 0, 0), (R.upperArm - 0.004) * L, rig.skin, d.sides ?? 8, d.coarse ? 2 : 3);
  lump.loft(
    thin(
      tubeRings(at(0, 0, 0), at(0, -FOREARM, 0), [
        { t: 0, r: R.forearm * L, color: rig.skin },
        { t: 0.25, r: (R.forearm + 0.002) * L, color: rig.skin },
        { t: 1, r: R.forearmWrist * L, color: rig.skin },
      ]),
      d,
    ),
    d.sides ?? 8,
  );
  if (openHand) {
    const h = rig.hand;
    const ring = (y: number, width: number, depth: number): Ring => ({
      c: [0, -FOREARM + y * h, 0],
      u: [width * h, 0, 0],
      v: [0, 0, depth * h],
      color: rig.skin,
    });
    // Open mitten, broad knuckles, tapered fingers, thumb visibly separated from the palm.
    lump.loft(
      [
        ring(0.045, 0, 0),
        ring(0.035, 0.025, 0.02),
        ring(-0.005, 0.045, 0.018),
        ring(-0.075, 0.038, 0.015),
        ring(-0.09, 0, 0),
      ],
      8,
    );
    lump.loft(
      tubeRings(
        [openHand * 0.03 * h, -FOREARM, 0],
        [openHand * 0.075 * h, -FOREARM - 0.035 * h, 0.01 * h],
        [
          { t: 0, r: 0.018 * h, color: rig.skin },
          { t: 1, r: 0.013 * h, color: rig.skin },
        ],
        { end: 'dome' },
      ),
      5,
    );
  } else {
    const h = rig.hand;
    // Palm over the hood, curled finger pad around its front. +z in the forearm frame
    // turns down toward the lever on the hoods, leaving the hood horn visible above the web.
    lump.loft(
      blobRings(
        at(0, -FOREARM + 0.008 * h, -0.005 * h),
        [0.045 * h, 0.032 * h, 0.026 * h],
        d.coarse ? 2 : 4,
        rig.skin,
      ),
      d.sides ?? 8,
    );
    lump.loft(
      tubeRings(
        at(0, -FOREARM - 0.02 * h, 0.012 * h),
        at(0, -FOREARM - 0.023 * h, 0.048 * h),
        [
          { t: 0, r: [0.024 * h, 0.033 * h], color: rig.skin },
          { t: 1, r: [0.018 * h, 0.028 * h], color: rig.skin },
        ],
        { start: 'shallow', end: true },
      ),
      d.sides ?? 8,
    );
  }
  if (!openHand) {
    const h = rig.hand;
    lump.loft(
      tubeRings(
        at(0.035 * h, -FOREARM + 0.012 * h, 0),
        at(0.052 * h, -FOREARM - 0.012 * h, 0.026 * h),
        [
          { t: 0, r: 0.014 * h, color: rig.skin },
          { t: 1, r: 0.011 * h, color: rig.skin },
        ],
        { end: true },
      ),
      4,
    );
  }

  return lump;
}

export function thighLump(kit: Kit, rig: RoundRig, d: Detail = {}, trousers = false): Lump {
  const lump = new Lump();
  const L = rig.limb;
  const R = LIMB_RADIUS;
  // Long trousers keep the cloth to the knee; shorts end in the cuff.
  const below = trousers ? kit.shorts : rig.skin;
  // Athletic quad mass peaks below the hip, then tapers through the long bib cuff to the knee.
  // Both section axes use the same mass ordering; the proximal ring nests into the glutes.
  lump.loft(
    thin(
      tubeRings(
        at(0, 0, 0),
        at(0, -rig.thigh, 0),
        [
          { t: 0, r: [R.thigh * 0.88 * L, R.thigh * 0.88 * L], color: kit.shorts },
          { t: 0.3, r: R.thigh * L, color: kit.shorts },
          { t: 0.5, r: R.thigh * 0.97 * L, color: kit.shorts },
          { t: 0.7, r: R.thigh * 0.81 * L, color: kit.shorts },
          { t: 0.7, r: R.thigh * 0.81 * L, color: kitAccent(kit) },
          { t: 0.8, r: R.thigh * 0.74 * L, color: kitAccent(kit) },
          { t: 0.8, r: R.thigh * 0.74 * L, color: below },
          { t: 1, r: R.thighKnee * RACER_STYLE.joint, color: below },
        ],
        { start: 'shallow' },
      ),
      d,
    ),
    d.sides ?? 8,
  );
  return lump;
}

export function shinLump(rig: RoundRig, d: Detail = {}, trouser?: number): Lump {
  const lump = new Lump();
  const L = rig.limb;
  const R = LIMB_RADIUS;
  const skin = trouser ?? rig.skin;
  const sock = trouser ?? rig.appearance?.sock ?? SOCK;
  ball(lump, at(0, 0, 0), R.thighKnee * RACER_STYLE.joint, skin, d.sides ?? 8, d.coarse ? 1 : 2);
  lump.loft(
    thin(
      tubeRings(at(0, 0, 0), at(0, -rig.shin, 0), [
        { t: 0, r: R.thighKnee * RACER_STYLE.joint, color: skin },
        { t: 0.28, r: R.calf * lerp(1, 1 + 2 * (RACER_STYLE.calf - 1), rig.style), color: skin },
        // Mid-calf socks keep a hard hem and a narrow ankle at both LODs.
        { t: 1 - RACER_STYLE.sockFraction, r: 0.052 * L, color: skin },
        { t: 1 - RACER_STYLE.sockFraction, r: 0.052 * L, color: sock },
        { t: 1, r: SOCK_R * RACER_STYLE.joint, color: sock },
      ]),
      { ...d, step: 1 },
    ),
    d.sides ?? 8,
  );
  return lump;
}

/**
 * A white road shoe in its own space: origin at the ankle, toe toward -z. About 28 cm long and
 * 10.5 cm across at the ball, with a rounded heel cup, a collar the sock goes into, a rounded toe
 * box and a thin dark sole.
 */
export function shoeLump(
  rig: RoundRig,
  d: Detail = {},
  upper: number = rig.appearance?.shoe ?? SHOE,
): Lump {
  const lump = new Lump();
  const k = rig.shoe;
  const ring = (z: number, top: number, width: number): Ring => ({
    c: at(0, -0.065 * k, z * k),
    u: at(width * k, 0, 0),
    v: at(0, (top + 0.065) * k, 0),
    shape: (a) => [Math.cos(a), Math.max(0, Math.sin(a))],
    color: (a) => (Math.sin(a) <= 0 ? SOLE : upper),
  });
  lump.loft(
    [
      ring(0.08, -0.025, 0),
      ring(0.06, 0.0274, 0.035),
      ring(0.025, 0.0274, 0.046),
      ring(-0.04, 0.0274, 0.0504),
      ring(-0.08, 0.022, 0.049),
      ring(-0.15, 0.005, 0.039),
      ring(-0.19, -0.012, 0.022),
      ring(-0.2, -0.045, 0),
    ].filter((_, i) => !d.coarse || [0, 1, 3, 5, 7].includes(i)),
    d.sides ?? 8,
  );
  // Two compact closure dials, visible as dark disks on the white instep.
  for (const [z, y] of [
    [-0.015, 0.014],
    [-0.065, 0.013],
  ]) {
    lump.loft(
      tubeRings(
        at(0.018 * k, y! * k, z! * k),
        at(0.018 * k, (y! + 0.004) * k, z! * k),
        [
          { t: 0, r: 0.009 * k, color: 0x72747a },
          { t: 1, r: 0.009 * k, color: 0x72747a },
        ],
        { end: true },
      ),
      4,
    );
  }
  return lump;
}

export const quatFromDown = (dir: Vector3): Quaternion =>
  new Quaternion().setFromUnitVectors(new Vector3(0, -1, 0), dir.clone().normalize());

/** How a rider sits, by effort and grip: pitch change from the scene's, the slide forward, the rise. */
export function seat(posture?: Posture): { pitch: number; slide: number; rise: number } {
  // The scene tips the torso to -0.95 on the hoods (back about 35 degrees above horizontal). The
  // harder the effort (0 to 1, smoothed by the scene), the lower the back, to about 21 degrees
  // working hard and 15 on the rivet, the hips sliding forward a touch (exertion.ts); the shoulders
  // come down and forward with it and the arms bend, the hands staying on the bar.
  const amount = posture?.exertion ?? exertionOfEffort(posture?.effort ?? 'cruising');
  let { pitch, slide } = leanOf(amount);
  const push = posture?.push ?? 0;
  const standing = push * (posture?.climb ?? 0) * 0.65;
  pitch -= ((11 * Math.PI) / 180) * push;
  pitch += (0.36 - pitch) * standing;
  slide += (0.14 - slide) * standing;
  let rise = 0.12 * standing;
  if (posture?.grip === 'drops') {
    pitch = Math.min(pitch, -0.015);
    slide = Math.max(slide, 0.03);
  }
  if (posture?.windUp) {
    pitch = 0.36;
    slide = posture.grip === 'drops' ? 0.2 : 0.14;
    rise = 0.12;
  }
  return { pitch, slide, rise };
}

export function buildRoundBody(life: Kit, style = 0, appearance?: RiderAppearance): RoundBody {
  const rig = rigFor(style);
  if (appearance) {
    rig.appearance = appearance;
    rig.skin = appearance.skin;
  }
  const kit: Kit = {
    jersey: bolder(life.jersey, rig.style),
    shorts: bolder(life.shorts, rig.style),
    helmet: appearance ? appearanceHelmet(appearance, life.helmet) : bolder(life.helmet, rig.style),
  };
  const lean = new Group();

  // The bike, built at life size in a group scaled with the legs (the feet still reach the pedals).
  const bike = new Group();
  bike.scale.setScalar(rig.bike);
  lean.add(bike);
  const part = (
    name: string,
    key: string,
    make: () => Lump,
    parent: Object3D,
    double = false,
  ): void => {
    meshOf(shared(`${name}|${key}|${rig.style}`, make), parent, name, rig.style, double);
  };
  part('frame', `${rig.tube}`, () => frameMesh(rig.tube, rig.bike), bike);
  const wheels: [Group, Group] = [
    wheelGroup(REAR_AXLE[1], rig.tire, rig.style, true),
    wheelGroup(FRONT_AXLE[1], rig.tire, rig.style),
  ];
  bike.add(wheels[0], wheels[1]);
  const crank = new Group();
  crank.position.set(0, BRACKET[0], BRACKET[1]);
  const armX = crankArmX(rig.pedalX, rig.shoe);
  part('crank', `${rig.tube}|${armX}`, () => crankLump(rig.tube, armX), crank);
  part('chainring', '', chainringLump, crank, true);
  // The bottom bracket joins the cranks and the frame: a shell across the frame and a spindle from
  // one crank's inner face to the other's.
  part('bottom bracket', '', bracketShellLump, bike);
  part('bb spindle', `${armX}`, () => bracketSpindleLump(armX - CRANK_HALF), bike);
  part('fork crown', `${rig.tube}`, () => forkCrownLump(rig.tube), bike);
  // The drivetrain and brakes (static): chain, derailleur, calipers on the left fork leg and chainstay.
  part('chain', '', chainLump, bike);
  part('derailleur', '', derailleurLump, bike);
  part(
    'caliper front',
    '',
    () => caliperLump(at(-0.052, FRONT_AXLE[0] + 0.03, FRONT_AXLE[1] + 0.062)),
    bike,
  );
  part(
    'caliper rear',
    '',
    () => caliperLump(at(-0.058, REAR_AXLE[0] + 0.01, REAR_AXLE[1] - 0.068)),
    bike,
  );
  bike.add(crank);
  const pedals: [Object3D, Object3D] = [new Object3D(), new Object3D()];
  lean.add(...pedals);
  pedals.forEach((pedal, i) => {
    const side = i === 0 ? -1 : 1;
    part('pedal', `${rig.shoe}`, () => pedalLump(rig.shoe), pedal);
    part(
      'spindle',
      `${side}|${rig.pedalX - armX}`,
      () => spindleLump(side, rig.pedalX - armX),
      pedal,
    );
  });

  // The rider's body, and the head on its own pivot so it can stay level.
  const torso = new Group();
  torso.position.copy(rig.torso);
  torso.rotation.x = TORSO_PITCH;
  const bodyMesh = mesh(bodyLump(kit, rig), torso, 'body', rig.style);
  const head = new Group();
  head.position.set(0, rig.headPivot, HEAD_Z);
  head.scale.setScalar(rig.head);
  mesh(headLump(kit, rig), head, 'head', rig.style);
  mesh(helmetLump(kit), head, 'helmet', rig.style);
  part('straps', `${rig.skin}`, () => strapsLump(rig.skin), head);
  mesh(glassesLump(kit, false, appearance?.lens), head, 'glasses', rig.style, true);
  part('cradle', '', cradleLump, head);
  torso.add(head);
  lean.add(torso);

  const sides = [-1, 1] as const;
  const armGeometry = {
    upper: upperArmLump(kit, rig).build(),
    fore: shared(`forearm|${rig.style}|${rig.skin}`, () => forearmLump(rig)),
  };
  const upperArms: Mesh[] = [];
  const foreArms: Mesh[] = [];
  const hands: Object3D[] = [];
  const armMaterial = material(rig.style);
  for (let i = 0; i < sides.length; i++) {
    const upper = new Mesh(armGeometry.upper, armMaterial);
    const fore = new Mesh(armGeometry.fore, armMaterial);
    const hand = new Object3D();
    hand.position.set(0, -FOREARM, 0);
    fore.add(hand);
    lean.add(upper, fore);
    upperArms.push(upper);
    foreArms.push(fore);
    hands.push(hand);
  }

  const legGeometry = {
    thigh: thighLump(kit, rig).build(),
    shin: shared(`shin|${rig.style}|${rig.skin}|${appearance?.sock}`, () => shinLump(rig)),
    shoe: shared(`shoe|${rig.style}|${appearance?.shoe}`, () => shoeLump(rig)),
  };
  const legMaterial = material(rig.style);
  const legMeshes: Mesh[] = [];
  const hips: Group[] = [];
  const knees: Group[] = [];
  const ankles: Group[] = [];
  for (const side of sides) {
    const hip = new Group();
    hip.position.set(side * rig.hipX, rig.hip[0], rig.hip[1]);
    const thigh = new Mesh(legGeometry.thigh, legMaterial);
    hip.add(thigh);
    lean.add(hip);
    const knee = new Group();
    knee.add(new Mesh(legGeometry.shin, legMaterial));
    lean.add(knee);
    const ankle = new Group();
    ankle.add(new Mesh(legGeometry.shoe, legMaterial));
    lean.add(ankle);
    legMeshes.push(thigh);
    hips.push(hip);
    knees.push(knee);
    ankles.push(ankle);
  }

  const placeLegs = (
    angle: number,
    posture: Posture | undefined,
    up: number,
    forward: number,
  ): void => {
    const leaned = posture && Math.abs(posture.lean) > 0.12 ? Math.sign(posture.lean) : 0;
    const hipPoint: Point = [rig.hip[0] + up, rig.hip[1] - forward];
    for (const index of [0, 1] as const) {
      const side = sides[index];
      const a = angle + index * Math.PI;
      const [py, pz] = pedalPoint(a, rig.bracket, rig.crank);
      pedals[index]!.position.set(side * rig.pedalX, py, pz);
      const hip = hips[index]!;
      const knee = knees[index]!;
      const ankle = ankles[index]!;
      hip.position.set(side * rig.hipX, hipPoint[0], hipPoint[1]);
      // Cornering: the inside knee points out a little.
      const out = side === leaned ? side * 0.05 : 0;
      // The foot sits over its pedal and the knee tracks between hip and pedal (hip width stays).
      // The legs are solved in the side plane, so each segment's sideways offset comes off its
      // length there: in three dimensions the thigh and shin keep their true lengths.
      const kneeX = side * (rig.hipX + 0.6 * (rig.pedalX - rig.hipX)) + out;
      const ankleX = side * rig.pedalX;
      const inPlane = (length: number, dx: number): number => Math.sqrt(length * length - dx * dx);
      const footPitch = 0.1 * Math.cos(a);
      const up = ANKLE_UP * rig.shoe,
        back = ANKLE_BACK * rig.shoe;
      const target: Point = [
        py + up * Math.cos(footPitch) - back * Math.sin(footPitch),
        pz + up * Math.sin(footPitch) + back * Math.cos(footPitch),
      ];
      pedals[index]!.rotation.x = footPitch;
      const leg = solveLeg(
        hipPoint,
        target,
        inPlane(rig.thigh, kneeX - side * rig.hipX),
        inPlane(rig.shin, ankleX - kneeX),
      );
      const kneePos = new Vector3(kneeX, leg.knee[0], leg.knee[1]);
      const anklePos = new Vector3(ankleX, leg.ankle[0], leg.ankle[1]);
      hip.quaternion.copy(quatFromDown(kneePos.clone().sub(hip.position)));
      knee.position.copy(kneePos);
      knee.quaternion.copy(quatFromDown(anklePos.clone().sub(kneePos)));
      ankle.position.copy(anklePos);
      // Toe a little down at the bottom of the stroke (heel up), up at the top.
      ankle.rotation.set(footPitch, 0, 0);
    }
  };

  // The shoulder joint in torso space: narrow, up the lumbar axis and rolled forward.
  const shoulderLocal = (side: number): Vector3 =>
    new Vector3(
      side * SHOULDER_X * rig.chunkX,
      SHOULDER_Y * rig.torsoLen,
      SHOULDER_Z * rig.torsoLen,
    );

  const gripFor = (side: number, grip: 'hoods' | 'drops'): Vec3 => {
    const g = rig.grips[grip];
    return [side * g[0], g[1], g[2]];
  };

  const bodyPositions = bodyMesh.geometry.getAttribute('position');
  const support = Array.from({ length: bodyPositions.count }, (_, i) =>
    new Vector3().fromBufferAttribute(bodyPositions, i),
  ).filter((v) => v.y <= 0.04);
  const supportPoint = new Vector3();
  const sit = (rise: number, slide: number): void => {
    torso.updateMatrix();
    let bottom = Infinity;
    for (const v of support)
      bottom = Math.min(bottom, supportPoint.copy(v).applyQuaternion(torso.quaternion).y);
    torso.position.set(0, SADDLE_TOP[0] * rig.bike - bottom + rise, rig.torso.z - slide);
    torso.updateMatrix();
  };

  const placeArms = (grip: 'hoods' | 'drops', push: number): void => {
    const shoulderOf = (side: number): Vector3 => shoulderLocal(side).applyMatrix4(torso.matrix);
    torso.updateMatrix();
    sides.forEach((side, i) => {
      const shoulder = shoulderOf(side);
      const target = gripFor(side, grip);
      // A perpendicular hint in the sagittal plane keeps elbows between shoulder and grip widths.
      const arm = solveArm([shoulder.x, shoulder.y, shoulder.z], target, UPPER_ARM, FOREARM, [
        -side * push * 0.1,
        target[2] - shoulder.z,
        shoulder.y - target[1],
      ]);
      const elbow = new Vector3(...arm.elbow);
      const hand = new Vector3(...arm.hand);
      upperArms[i]!.position.copy(shoulder);
      upperArms[i]!.quaternion.copy(quatFromDown(elbow.clone().sub(shoulder)));
      foreArms[i]!.position.copy(elbow);
      foreArms[i]!.quaternion.copy(quatFromDown(hand.clone().sub(elbow)));
    });
  };

  let lastBase = TORSO_PITCH;
  let lastOut = Number.NaN;
  const pedal = (angle: number, posture?: Posture): void => {
    const drops = posture?.grip === 'drops';
    const { pitch, slide, rise } = seat(posture);
    // The scene sets the torso's pitch afresh each frame; called again with nothing in between
    // (a test, a viewer), this must not add the posture twice.
    const base = torso.rotation.x === lastOut ? lastBase : torso.rotation.x;
    torso.rotation.x = base + pitch;
    const push = posture?.windUp ? 0 : (posture?.push ?? 0);
    torso.rotation.z = Math.sin(angle) * 0.035 * push;
    lastBase = base;
    // The pelvis and the hips move together: forward on the saddle nose, up out of the saddle,
    // and the legs are solved again from the new hip.
    sit(rise, slide);
    // Reach by leaning from the supported hips, never by dragging the seat through the saddle.
    const reachable = (): boolean =>
      sides.every((side) => {
        const shoulder = shoulderLocal(side).applyMatrix4(torso.matrix);
        return (
          shoulder.distanceTo(new Vector3(...gripFor(side, drops ? 'drops' : 'hoods'))) <=
          UPPER_ARM + FOREARM - 0.004
        );
      });
    if (!reachable()) {
      let high = torso.rotation.x,
        low = -1.4;
      for (let i = 0; i < 16; i++) {
        torso.rotation.x = (low + high) / 2;
        sit(rise, slide);
        if (reachable()) low = torso.rotation.x;
        else high = torso.rotation.x;
      }
      torso.rotation.x = low;
      sit(rise, slide);
    }
    if (rise > 0 && posture) {
      let ceiling = Infinity;
      for (const index of [0, 1]) {
        const a = angle + index * Math.PI;
        const [py, pz] = pedalPoint(a, rig.bracket, rig.crank);
        const footPitch = 0.1 * Math.cos(a);
        const ty =
          py +
          ANKLE_UP * rig.shoe * Math.cos(footPitch) -
          ANKLE_BACK * rig.shoe * Math.sin(footPitch);
        const tz =
          pz +
          ANKLE_UP * rig.shoe * Math.sin(footPitch) +
          ANKLE_BACK * rig.shoe * Math.cos(footPitch);
        const spread = rig.pedalX - rig.hipX;
        const side = sides[index]!;
        const out = Math.abs(posture.lean) > 0.12 && side === Math.sign(posture.lean) ? 0.05 : 0;
        const reach =
          (Math.sqrt(rig.thigh ** 2 - (spread * 0.6 + out) ** 2) +
            Math.sqrt(rig.shin ** 2 - (spread * 0.4 - out) ** 2)) *
          Math.cos((12.5 * Math.PI) / 180);
        const hipZ = rig.hip[1] - slide;
        ceiling = Math.min(
          ceiling,
          ty + Math.sqrt(Math.max(0, reach ** 2 - (hipZ - tz) ** 2)) - rig.hip[0] + rig.torso.y,
        );
      }
      torso.position.y = Math.min(torso.position.y, ceiling);
      torso.updateMatrix();
    }
    lastOut = torso.rotation.x;
    placeArms(drops ? 'drops' : 'hoods', push);
    // The head stays level, a few degrees below it, looking up the road however flat the back is.
    head.rotation.x = -torso.rotation.x + 0.035 - push * 0.06;
    placeLegs(angle, posture, torso.position.y - rig.torso.y, rig.torso.z - torso.position.z);
    crank.rotation.x = -angle;
    wheels[0].rotation.x = -angle * WHEEL_PER_CRANK;
    wheels[1].rotation.x = -angle * WHEEL_PER_CRANK;
  };
  pedal(0);

  const links = (): JointLink[] => {
    lean.updateWorldMatrix(true, true);
    const toLean = (o: Object3D, p: Vector3): Vector3 =>
      lean.worldToLocal(o.localToWorld(p.clone()));
    const out: JointLink[] = [];
    sides.forEach((side, i) => {
      const name = side < 0 ? 'left' : 'right';
      out.push(
        {
          name: `${name} shoulder`,
          a: toLean(torso, shoulderLocal(side)),
          b: toLean(upperArms[i]!, new Vector3()),
          ball: SLEEVE_RADIUS * rig.limb,
          radii: [SLEEVE_RADIUS * rig.limb],
        },
        {
          name: `${name} elbow`,
          a: toLean(upperArms[i]!, new Vector3(0, -UPPER_ARM, 0)),
          b: toLean(foreArms[i]!, new Vector3()),
          ball: (LIMB_RADIUS.upperArm - 0.004) * rig.limb,
          radii: [(LIMB_RADIUS.upperArm - 0.005) * rig.limb, LIMB_RADIUS.forearm * rig.limb],
        },
        {
          name: `${name} wrist`,
          a: toLean(foreArms[i]!, new Vector3(0, -FOREARM, 0)),
          b: toLean(hands[i]!, new Vector3()),
          ball: 0.045 * rig.hand,
          radii: [LIMB_RADIUS.forearmWrist * rig.limb],
        },
        {
          name: `${name} hip`,
          a: toLean(hips[i]!, new Vector3()),
          b: toLean(hips[i]!, new Vector3()),
          ball: (LIMB_RADIUS.thigh + 0.003) * rig.limb,
          radii: [(LIMB_RADIUS.thigh + 0.003) * rig.limb],
        },
        {
          name: `${name} knee`,
          a: toLean(hips[i]!, new Vector3(0, -rig.thigh, 0)),
          b: toLean(knees[i]!, new Vector3()),
          ball: (LIMB_RADIUS.thighKnee + 0.003) * rig.limb,
          radii: [LIMB_RADIUS.thighKnee * rig.limb, LIMB_RADIUS.thighKnee * rig.limb],
        },
        {
          name: `${name} ankle`,
          a: toLean(knees[i]!, new Vector3(0, -rig.shin, 0)),
          b: toLean(ankles[i]!, new Vector3()),
          ball: 0.068 * rig.shoe,
          radii: [SOCK_R * rig.limb],
        },
      );
    });
    return out;
  };

  const wheelNormal = new Vector3();
  const toCamera = new Vector3();
  const faceCamera = (camera: Camera): void => {
    for (const wheel of wheels) {
      const face = wheel.getObjectByName('spokes');
      if (!face) continue;
      // The face lies in the wheel's y-z plane, so its normal is the group's +x.
      wheelNormal.set(1, 0, 0).transformDirection(wheel.matrixWorld);
      wheel.getWorldPosition(toCamera);
      const distance = camera.getWorldPosition(new Vector3()).distanceTo(toCamera);
      toCamera.subVectors(camera.getWorldPosition(new Vector3()), toCamera).normalize();
      // Seen within about 8 degrees of edge-on, a flat face is a column of flickering pixels. And
      // beyond a few meters 3 mm spokes are a third of a pixel wide and shimmer as they turn: a faint
      // blur disc stands in for them.
      const seen = Math.abs(wheelNormal.dot(toCamera)) > 0.14;
      // An orthographic view has no distance to lose detail over: it always shows the spokes.
      const near = 'isOrthographicCamera' in camera || distance < BIKE.spokeNearDistance;
      face.visible = seen && near;
      const blur = wheel.getObjectByName('blur');
      if (blur) blur.visible = !near;
    }
  };

  return {
    rig,
    kit,
    lean,
    torso,
    legs: [legMeshes[0]!, legMeshes[1]!],
    joints: {
      pedals,
      ankles: [ankles[0]!, ankles[1]!],
      knees: [knees[0]!, knees[1]!],
      hands: [hands[0]!, hands[1]!],
      hips: [hips[0]!, hips[1]!],
      upperArms: [upperArms[0]!, upperArms[1]!],
      foreArms: [foreArms[0]!, foreArms[1]!],
      bikeParts: [bike, ...pedals],
      head,
      body: bodyMesh,
      riderParts: [torso, ...upperArms, ...foreArms, ...hips, ...knees, ...ankles],
      wheels,
      crank,
      links,
    },
    pedal,
    faceCamera,
  };
}
