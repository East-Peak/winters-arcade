import {
  CircleGeometry,
  Color,
  DataTexture,
  DoubleSide,
  Camera,
  Group,
  LinearFilter,
  LinearMipmapLinearFilter,
  Matrix4,
  Mesh,
  MeshLambertMaterial,
  MeshToonMaterial,
  NearestFilter,
  Object3D,
  RedFormat,
  Quaternion,
  RGBAFormat,
  SRGBColorSpace,
  UnsignedByteType,
  Vector3,
} from 'three';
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
const REAR_AXLE = side(-0.407, 0.07);
const FRONT_AXLE = side(0.585, 0.07);
const SEAT_ANGLE = (73.5 * Math.PI) / 180;
const HEAD_ANGLE = (73 * Math.PI) / 180;
const SEAT_TUBE_TOP = side(-0.148, 0.499);
const HEAD_TUBE_TOP = side(0.39, 0.565);
const HEAD_TUBE_BOTTOM = side(0.435, 0.417);
/** The saddle top's centre sits on the seatpost line, 2 cm under the nominal 0.71 so the leg is not locked. */
const SADDLE_TOP = side(-0.2046, 0.69);
const SADDLE_LENGTH = 0.26;
const STEERER_TOP: [number, number] = [
  HEAD_TUBE_TOP[0] + 0.025 * Math.sin(HEAD_ANGLE),
  HEAD_TUBE_TOP[1] + 0.025 * Math.cos(HEAD_ANGLE),
];
/** Stem level to a few degrees down: the clamp is a touch under the steerer's top. */
const BAR_CLAMP = side(0.49, 0.578);
const BAR_HALF_WIDTH = 0.19; // bar 0.38 center to center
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
export const LIMB_RADIUS = {
  thigh: 0.085,
  thighKnee: 0.055,
  calf: 0.055,
  ankle: 0.035,
  upperArm: 0.04,
  forearm: 0.035,
  forearmWrist: 0.0275,
};

/** The hip joint, about 9 cm above the saddle top and 6 cm behind its middle (the back two thirds). */
export const HIP: Point = [SADDLE_TOP[0] + 0.09, SADDLE_TOP[1] + 0.02];
/**
 * Rider and bike are drawn this much larger than the game's 1.3 actor scale, together and
 * uniformly (nothing is fattened): so the bunch reads from the high chase camera.
 */
export const ROUND_SCALE = 1.15;
/** The ankle sits this far above and behind the pedal axle (the ball of the foot is on the axle). */
const ANKLE_UP = 0.105;
const ANKLE_BACK = 0.125;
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
const HIP_X = 0.09; // hip joints 0.18 apart

/**
 * The drop bar in the side plane (y, z) and its width (x): level tops from the clamp to the brake
 * hood (a 3 degree climb), a hood 9 cm long that is level along its top and ends in a horn, then
 * the drop: it leaves forward, curves down through a half circle of 6.25 cm radius and runs back
 * under the start of the hood. The hoods are toed in about 8 degrees.
 */
const HOOD_LENGTH = 0.09;
const HORN_HEIGHT = 0.035;
const HOOD_TOE_IN = 0.0127; // 8 degrees over the hood's length
function barPath(): {
  points: [number, number, number][];
  hoodStart: [number, number];
  hoodFront: [number, number];
  hand: [number, number];
  drop: [number, number];
} {
  const topLength = 0.05;
  const hoodStart: [number, number] = [
    BAR_CLAMP[0] + topLength * Math.tan((3 * Math.PI) / 180),
    BAR_CLAMP[1] - topLength,
  ];
  const hoodFront: [number, number] = [hoodStart[0], hoodStart[1] - HOOD_LENGTH];
  const wide = BAR_HALF_WIDTH;
  const narrow = BAR_HALF_WIDTH - HOOD_TOE_IN;
  const points: [number, number, number][] = [
    [BAR_CLAMP[0], BAR_CLAMP[1], wide],
    [hoodStart[0], hoodStart[1], wide],
    [hoodFront[0], hoodFront[1], narrow],
  ];
  // A heading is the angle of the direction (dz, dy) = (cos, sin): 0 points rearward, 180 forward,
  // 270 straight down. The bar leaves the hood forward (180) and comes back rearward (360).
  let [y, z] = hoodFront;
  let heading = Math.PI;
  const radius = 0.0625;
  const steps = 6;
  for (let i = 0; i < steps; i++) {
    const a1 = heading + Math.PI / steps;
    z += radius * (Math.sin(a1) - Math.sin(heading));
    y += radius * (-Math.cos(a1) + Math.cos(heading));
    heading = a1;
    points.push([y, z, narrow]);
  }
  // The run back along the bottom, ending under the hood's start.
  const run: [number, number] = [y, z + HOOD_LENGTH - 0.005];
  points.push([run[0], run[1], narrow]);
  const hand: [number, number] = [
    hoodStart[0] + 0.02,
    hoodStart[1] - 0.04, // centered on the hood body, behind the horn
  ];
  const drop: [number, number] = [y, z + 0.045];
  return { points, hoodStart, hoodFront, hand, drop };
}
const BAR = barPath();

/** The bike's key dimensions, for the tests and the annotated drawings. */
export const BIKE = {
  wheelRadius: WHEEL_R,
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
  barDrop: BAR.hoodStart[0] - Math.min(...BAR.points.map((p) => p[0])),
  barReach: BAR_CLAMP[1] - Math.min(...BAR.points.map((p) => p[1])),
};

/** Where the hands go, in lean space for the right side: the ball sits on the bar, which runs through it. */
export const GRIPS = {
  // Hand centers 0.36 apart: the hoods are toed in a little.
  hoods: [0.18, BAR.hand[0], BAR.hand[1]] as Vec3,
  drops: [0.18, BAR.drop[0], BAR.drop[1]] as Vec3,
};

/**
 * The rider's dimensions at a style: 0 is life proportions, 1 is the full arcade caricature (big
 * head and hands, big shoes, a chunkier body, thicker limbs, legs 10% shorter with the bike scaled
 * to match). Every number interpolates linearly. Built into the model once; nothing per frame.
 */
export interface RoundRig {
  style: number;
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
  const B = lerp(1, 0.85, s);
  const T = lerp(1, 0.9, s);
  const head = lerp(1, 2, s);
  const hipX = HIP_X * lerp(1, 1.6, s);
  const scaled = (g: Vec3): Vec3 => [g[0] * B, g[1] * B, g[2] * B];
  return {
    style: s,
    bike: B,
    hip: [HIP[0] * B, HIP[1] * B],
    hipX,
    pedalX: hipX + 0.04,
    bracket: [BRACKET[0] * B, BRACKET[1] * B],
    crank: CRANK * B,
    thigh: THIGH * B,
    shin: SHIN * B,
    grips: { hoods: scaled(GRIPS.hoods), drops: scaled(GRIPS.drops) },
    torso: TORSO_POSITION.clone().multiplyScalar(B),
    limb: lerp(1, 1.7, s),
    chunkX: lerp(1, 1.5, s),
    chunkZ: lerp(1, 1.4, s),
    pelvis: lerp(1, 1.3, s),
    torsoLen: T,
    grow: lerp(1, 1.3, s),
    tube: lerp(1, 1.6, s),
    tire: lerp(1, 1.8, s),
    ankle: B * (1 + (lerp(1, 1.8, s) - 1) * 0.4),
    skin: warmer(PALETTE.skin, s),
    head,
    hand: lerp(1, 2, s),
    shoe: lerp(1, 1.8, s),
    // The neck is nearly gone at toy: the chin sinks to the shoulders, the head sits on the torso.
    headPivot: lerp(0.545, 0.5, s) * T + 0.115 * head,
  };
}

/** Skin pushed a little toward a warm orange at full style. */
function warmer(hex: number, style: number): number {
  const a = new Color().setHex(hex, SRGBColorSpace);
  const b = new Color().setHex(0xf29a68, SRGBColorSpace);
  return a.lerp(b, 0.4 * style).getHex(SRGBColorSpace);
}

/** A kit color made bolder: more saturated by up to 20% at full style, the same lightness. */
function bolder(hex: number, style: number): number {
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
const HEAD_Z = -0.095;
const GLASSES = 0x2b2d33; // a dark gray shield, not black
const GLASSES_EDGE = 0x5d616c; // with a lighter top edge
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
  lean: Group;
  torso: Group;
  legs: readonly [Mesh, Mesh];
  joints: RoundJoints;
  pedal: (angle: number, posture?: Posture) => void;
  /** Hide the spoke faces of wheels the camera sees edge-on, where the alpha test would speckle. */
  faceCamera: (camera: Camera) => void;
}

interface Kit {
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
export const material = (style = 0): MeshLambertMaterial | MeshToonMaterial =>
  style > 0
    ? new MeshToonMaterial({ vertexColors: true, gradientMap: toonGradient() })
    : new MeshLambertMaterial({ vertexColors: true, flatShading: false });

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

export function mesh(lump: Lump, parent: Object3D, name?: string, style = 0): Mesh {
  const m = new Mesh(lump.build(), material(style));
  if (name) m.name = name;
  parent.add(m);
  return m;
}

/** A joint ball: a rounded blob that closes the gap where two segments meet at an angle. */
export function ball(lump: Lump, center: V3, r: number, color: number, sides = 6, lat = 2): void {
  lump.loft(blobRings(center, [r, r, r], lat, color), sides);
}

// ---------------------------------------------------------------- textures

let spokePixels: Uint8Array | null = null;

/** A wheel face drawn into a small texture: a rim ring, sixteen spokes, a hub. No image file. */
function spokeTexture(): DataTexture {
  const size = 64;
  if (!spokePixels) {
    spokePixels = new Uint8Array(size * size * 4);
    const rim = new Color(0x2a2a31);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const dx = x + 0.5 - size / 2;
        const dy = y + 0.5 - size / 2;
        const r = Math.hypot(dx, dy) / (size / 2);
        const a = Math.atan2(dy, dx);
        const spokes = 4; // lines through the hub: eight dark spokes
        const step = Math.PI / spokes;
        const off = Math.abs(((a % step) + step) % step);
        const across = Math.min(off, step - off) * r * (size / 2);
        const onSpoke = across < 1.1 && r > 0.1 && r < 0.95;
        const onRim = r > 0.9 && r <= 1;
        const onHub = r <= 0.12;
        const i = (y * size + x) * 4;
        const on = onSpoke || onRim || onHub;
        spokePixels[i] = (rim.getHex(SRGBColorSpace) >> 16) & 255;
        spokePixels[i + 1] = (rim.getHex(SRGBColorSpace) >> 8) & 255;
        spokePixels[i + 2] = rim.getHex(SRGBColorSpace) & 255;
        spokePixels[i + 3] = on ? 255 : 0;
      }
    }
  }
  const texture = new DataTexture(spokePixels, size, size, RGBAFormat, UnsignedByteType);
  texture.colorSpace = SRGBColorSpace;
  texture.magFilter = LinearFilter;
  // Mipmaps and anisotropy: a wheel seen edge-on or far away fades to its rim instead of
  // breaking into speckle (the alpha test drops the thin spokes as they shrink).
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

// ---------------------------------------------------------------- the bike

/** The rim is 50 mm deep and dark; the tire on it is thin. */
const RIM_DEPTH = 0.05;
const TIRE_DEPTH = 0.025;
const RIM_COLOR = 0x1d1d23;

function wheelGroup(z: number, fat = 1, style = 0): Group {
  // `fat` thickens the tire's cross-section (the arcade bike's balloon tires).
  const tireDepth = TIRE_DEPTH * fat;
  const rimOuter = WHEEL_R - tireDepth;
  const rimInner = rimOuter - RIM_DEPTH;
  const group = new Group();
  group.position.set(0, WHEEL_R, z);
  const tire = new Lump();
  // A deep dark rim with the tire on it, turned about the axle: one band from the rim's inside
  // edge out over the tire's rounded crown and back.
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
  );
  mesh(tire, group, 'tire', style);
  const face = new Mesh(
    new CircleGeometry(rimInner, 16).rotateY(Math.PI / 2),
    new MeshLambertMaterial({
      map: spokeTexture(),
      // Alpha test, not blending: a wheel seen through another rider's wheel must still sort right.
      alphaTest: 0.4,
      side: DoubleSide,
    }),
  );
  face.name = 'spokes';
  group.add(face);
  return group;
}

function frameMesh(k = 1): Lump {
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
      at(x * 0.04, HEAD_TUBE_BOTTOM[0], HEAD_TUBE_BOTTOM[1]),
      at(x * 0.055, FRONT_AXLE[0], FRONT_AXLE[1]),
      T.fork * k,
      f,
      3,
    );
  }
  // Tops of the bar across the clamp.
  rod(
    lump,
    at(-BAR_HALF_WIDTH, BAR_CLAMP[0], BAR_CLAMP[1]),
    at(BAR_HALF_WIDTH, BAR_CLAMP[0], BAR_CLAMP[1]),
    0.0125 * k,
    TAPE,
    4,
  );
  for (const side of [-1, 1]) {
    // One smooth loft along the curve; the bar is thicker through the hood.
    const pts = BAR.points;
    const rings: Ring[] = pts.map(([y, z, half], i) => {
      const next = pts[Math.min(pts.length - 1, i + 1)]!;
      const prev = pts[Math.max(0, i - 1)]!;
      const dy = next[0] - prev[0];
      const dz = next[1] - prev[1];
      const len = Math.hypot(dy, dz) || 1;
      const r = (i === 1 || i === 2 ? 0.016 : 0.0125) * k;
      // The ring lies across the bar: u along x, v perpendicular in the side plane.
      return {
        c: at(side * half, y, z),
        u: at(r, 0, 0),
        v: at(0, (dz / len) * r, (-dy / len) * r),
        color: TAPE,
      };
    });
    lump.loft(rings, 6);
    // The brake hood: its own lump, 9 cm long and level along its top, with an upturned horn at the
    // front for the heel of the hand to stop against.
    const x0 = side * BAR_HALF_WIDTH;
    const x1 = side * (BAR_HALF_WIDTH - HOOD_TOE_IN);
    const y = BAR.hoodStart[0] + 0.012;
    const a = at(x0, y, BAR.hoodStart[1] + 0.005);
    const b = at(x1, y, BAR.hoodFront[1] - 0.012);
    lump.loft(
      tubeRings(
        a,
        b,
        [
          { t: 0, r: [0.017 * k, 0.022 * k], color: PALETTE.bike },
          { t: 0.18, r: [0.022 * k, 0.03 * k], color: PALETTE.bike },
          { t: 0.8, r: [0.022 * k, 0.03 * k], color: PALETTE.bike },
          { t: 1, r: [0.019 * k, 0.026 * k], color: PALETTE.bike },
        ],
        { end: 'dome' },
      ),
      8,
    );
    lump.loft(
      blobRings(
        at(x1, y + 0.03 + HORN_HEIGHT * 0.5 - 0.012, BAR.hoodFront[1] - 0.004),
        [0.019 * k, (HORN_HEIGHT * 0.5 + 0.012) * k, 0.02 * k],
        3,
        PALETTE.bike,
      ),
      8,
    );
  }
  // Saddle: a long flattened oval, nose forward.
  lump.loft(
    blobRings(
      at(0, SADDLE_CENTER[0] - 0.025, SADDLE_CENTER[1]),
      [0.07 * k, 0.025 * k, SADDLE_LENGTH / 2],
      3,
      shade(PALETTE.bike, 1.1),
    ),
    8,
  );
  return lump;
}

function crankLump(k = 1): Lump {
  const lump = new Lump();
  // Local +y is the angle-0 direction; one arm per side, opposite each other.
  rod(lump, at(-0.095, 0, 0), at(-0.095, CRANK, 0), 0.014 * k, PALETTE.post, 3);
  rod(lump, at(0.095, 0, 0), at(0.095, -CRANK, 0), 0.014 * k, PALETTE.post, 3);
  return lump;
}

// ---------------------------------------------------------------- the rider

const SOCK_R = 0.037;

/** Shading falloff: how dark a shade factor goes, flattened as the style rises. */
const fall = (f: number, style: number): number => 1 - (1 - f) * (1 - 0.5 * style);

/**
 * The torso's cross-sections along a curved spine, bottom to top: y up the lumbar axis,
 * half-width, half-depth, the centre's z, and how far the spine has rolled forward toward
 * horizontal (degrees). Lumbar section about 33 degrees above horizontal, rounding over to nearly
 * flat across the upper back. Widest at the hips, a narrow waist, the deepest chest, narrow
 * shoulders. Rounded ovals throughout.
 */
const TORSO: readonly [number, number, number, number, number][] = [
  [-0.02, 0.16, 0.1, 0.0, 0],
  [0.0, 0.16, 0.1, 0.0, 0],
  [0.04, 0.152, 0.1, -0.001, 1],
  [0.12, 0.138, 0.097, -0.006, 2],
  [0.2, 0.12, 0.095, -0.012, 3],
  [0.36, 0.145, 0.115, -0.048, 13],
  [0.48, 0.155, 0.095, -0.095, 20],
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

/** The body (torso, three-pocket band, neck): one mesh in torso space, no limbs or head. */
function bodyLump(kit: Kit, rig: RoundRig): Lump {
  const lump = new Lump();
  const skin = rig.skin;
  const jersey = kit.jersey;
  const side = shade(jersey, fall(0.62, rig.style));
  const back = (a: number): number =>
    Math.sin(a) > 0.3 ? shade(jersey, fall(0.96, rig.style)) : jersey;
  const panel =
    (body: (a: number) => number) =>
    (a: number): number =>
      Math.abs(Math.cos(a)) > 0.78 ? side : body(a);
  const flat = (): number => jersey;
  // The hem's dip: the jersey reaches lower over the center of the back than at the sides.
  const hem =
    (cloth: number) =>
    (a: number): number =>
      Math.sin(a) > 0.8 && Math.abs(Math.cos(a)) < 0.45 ? cloth : kit.shorts;
  const ring = (
    y: number,
    rx: number,
    rz: number,
    cz: number,
    color: Ring['color'],
    roll = 0,
  ): Ring => {
    // The ring lies square to the curved spine: its depth axis tilts with the roll.
    const t = (roll * Math.PI) / 180;
    const depth = rz * chunkAt(y, rig).z;
    return {
      c: at(0, y > 0 ? y * rig.torsoLen : y, cz * (y > 0 ? rig.torsoLen : 1)),
      u: at(rx * chunkAt(y, rig).x, 0, 0),
      v: at(0, depth * Math.sin(t), depth * Math.cos(t)),
      color,
    };
  };
  const T = TORSO;
  lump.loft(
    [
      ring(-0.05, 0, 0, 0, kit.shorts),
      ring(-0.035, 0.11, 0.075, 0.0, kit.shorts),
      ring(T[0]![0], T[0]![1], T[0]![2], T[0]![3], kit.shorts),
      // The hem follows the body: snug, just above the widest part of the rump, dipping a little at
      // the center back. (Toy: a stripe in the helmet color along it, to read at distance.)
      ring(T[0]![0], T[0]![1], T[0]![2], T[0]![3], kit.shorts),
      ring(T[1]![0], T[1]![1], T[1]![2], T[1]![3], kit.shorts),
      ring(
        T[2]![0],
        T[2]![1],
        T[2]![2],
        T[2]![3],
        hem(rig.style > 0 ? kit.helmet : jersey),
        T[2]![4],
      ),
      ring(0.07, 0.146, 0.099, -0.004, rig.style > 0 ? kit.helmet : jersey, 1.5),
      ...(rig.style > 0 ? [ring(0.085, 0.144, 0.098, -0.005, jersey, 1.6)] : []),
      ring(T[3]![0], T[3]![1], T[3]![2], T[3]![3], panel(flat), T[3]![4]),
      ring(T[4]![0], T[4]![1], T[4]![2], T[4]![3], panel(flat), T[4]![4]),
      ring(T[5]![0], T[5]![1], T[5]![2], T[5]![3], panel(back), T[5]![4]),
      ring(T[6]![0], T[6]![1], T[6]![2], T[6]![3], back, T[6]![4]),
      ring(0.5, 0.12, 0.07, -0.108, back, 30),
      ring(0.535, 0, 0, -0.122, back, 40),
    ],
    10,
  );

  // The classic three-pocket band across the low back: three equal upright pockets sharing a
  // seam, a top edge line, darker than the jersey, lying flat on the cloth. The seams and the
  // top edge are dark enough to read from the chase camera at 540 lines.
  const cols = [-0.8, -0.3, -0.24, 0.24, 0.3, 0.8];
  // Taller at toy so the three pockets read at chase distance (the rows are in torso-table units).
  const rows =
    rig.style > 0
      ? [0.07, 0.07 + 0.2 * (1 + 0.6 * rig.style), 0.07 + 0.2 * (1 + 0.6 * rig.style) + 0.02]
      : [0.075, 0.2, 0.213];
  const grid: V3[][] = rows.map((y) => {
    const { rx, rz, cz } = torsoAxes(y, rig);
    return cols.map((u) => {
      // Along the back's curve: an ellipse, a hair inside the 10-sided rings, the band raised.
      const x = u * 0.9 * rx;
      const z = cz * rig.torsoLen + rz * 0.985 * Math.sqrt(1 - (x / rx) ** 2);
      return at(x, y * rig.torsoLen, z + 0.007);
    });
  });
  const pocket = shade(jersey, fall(0.7, rig.style));
  const seam = shade(jersey, fall(0.28, rig.style));
  lump.patch(grid, (r, c) => (r === 1 || c === 1 || c === 3 ? seam : pocket));

  // Neck: from inside the torso up to the head's pivot (shorter as the head grows).
  lump.loft(
    tubeRings(at(0, 0.4 * rig.torsoLen, -0.075), at(0, rig.headPivot, HEAD_Z), [
      { t: 0, r: [0.068 * rig.limb, 0.072 * rig.limb], color: skin },
      { t: 0.5, r: [0.062 * rig.limb, 0.066 * rig.limb], color: skin },
      { t: 1, r: [0.054 * rig.limb, 0.056 * rig.limb], color: skin },
    ]),
    10,
  );
  return lump;
}

/** The head: skull, ears, slim jaw, nose, wrap sunglasses, a compact helmet on the skull. Level frame, -z is the face. */
function headLump(kit: Kit, rig: RoundRig): Lump {
  const style = rig.style;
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
    [-0.085, 0.045, 0.06, -0.022],
    [-0.105, 0.025, 0.035, -0.035],
    [-0.115, 0, 0, -0.04],
  ];
  const hairOrSkin = (y: number) => (a: number) => (y > -0.04 && Math.sin(a) > 0.45 ? HAIR : skin);
  lump.loft(
    profile.map(([y, rx, rz, cz]) => ({
      c: at(0, y, cz),
      u: at(rx, 0, 0),
      v: at(0, 0, rz),
      color: hairOrSkin(y),
    })),
    8,
  );
  // A small wedge of a nose under the glasses, and a short dark mouth line.
  lump.loft(
    tubeRings(
      at(0, -0.008, -0.088),
      at(0, -0.045, -0.106),
      [
        { t: 0, r: 0.011, color: skin },
        { t: 1, r: 0.007, color: skin },
      ],
      { end: true },
    ),
    4,
  );
  lump.loft(blobRings(at(0, -0.072, -0.082), [0.016, 0.003, 0.006], 2, 0x7a3b32), 4);
  // Ears.
  for (const x of [-1, 1]) {
    lump.loft(blobRings(at(x * 0.0775, -0.01, 0.012), [0.01, 0.026, 0.02], 2, skin), 5);
  }
  // Wrap sunglasses: one large dark gray shield across the upper face, lighter along its top edge,
  // wrapping round to both temples.
  const onShield = (a: number): boolean =>
    Math.abs((((a * 180) / Math.PI - 270 + 540) % 360) - 180) < 78;
  const shield = (y: number, rx: number, rz: number, edge = false): Ring => ({
    c: at(0, y, 0),
    u: at(rx, 0, 0),
    v: at(0, 0, rz),
    color: (a) => (onShield(a) ? (edge ? GLASSES_EDGE : GLASSES) : hairOrSkin(y)(a)),
  });
  lump.loft(
    [
      shield(0.054, 0.0805, 0.0975, true),
      shield(0.046, 0.0808, 0.098),
      shield(-0.014, 0.0816, 0.0985),
    ],
    12,
  );
  // The helmet: a smooth rounded shell standing 3 to 4 cm off the skull, level and low just above
  // the glasses, with a short rounded tail past the back of the head and a few long front-to-back
  // vents (dark strips from the brow over the crown to the tail).
  const near = (a: number, deg: number, within: number): boolean =>
    Math.abs((((a * 180) / Math.PI - deg + 540) % 360) - 180) < within;
  const vents = (ringIndex: number) => (a: number) => {
    // Toy: a lighter band over the top (a glossy look) and a stripe in the jersey color from the
    // front to the back of the shell, so each rider can be told from behind; vents on the sides.
    if (style > 0.3 && ringIndex > 0) {
      if (near(a, 90, 20) || near(a, 270, 20)) return kit.jersey;
      if (near(a, 0, 14) || near(a, 180, 14)) return shade(kit.helmet, 0.5);
      return ringIndex === 1 ? shade(kit.helmet, 1.3) : kit.helmet;
    }
    const slot = ringIndex > 1 && [60, 120, 240, 300].some((deg) => near(a, deg, 14));
    return slot ? shade(kit.helmet, fall(0.35, style)) : kit.helmet;
  };
  // y, half-width, half-depth, center z (the shell reaches back past the skull).
  const shell: [number, number, number, number][] = [
    [0.0, 0.1, 0.12, 0.018],
    [0.04, 0.108, 0.128, 0.02],
    [0.08, 0.1, 0.12, 0.015],
    [0.115, 0.076, 0.09, 0.008],
    [0.145, 0.036, 0.046, 0.002],
    [0.155, 0, 0, 0],
  ];
  const dome: Ring[] = shell.map(([y, rx, rz, cz], i) => ({
    c: at(0, y, cz),
    u: at(rx, 0, 0),
    v: at(0, 0, rz),
    color: vents(i),
  }));
  lump.loft(dome, 12, new Matrix4().makeRotationX(0.25));
  return lump;
}

/** A short sleeve to above the elbow, then skin; a small joint ball at the shoulder, inside the jersey. */
function upperArmLump(kit: Kit, rig: RoundRig): Lump {
  const lump = new Lump();
  const L = rig.limb;
  const R = LIMB_RADIUS;
  lump.loft(
    tubeRings(
      at(0, 0, 0),
      at(0, -UPPER_ARM, 0),
      [
        { t: 0, r: (R.upperArm + 0.004) * L, color: kit.jersey },
        { t: 0.3, r: (R.upperArm + 0.004) * L, color: kit.jersey },
        { t: 0.62, r: R.upperArm * L, color: kit.jersey },
        { t: 0.65, r: (R.upperArm - 0.002) * L, color: rig.skin },
        { t: 1, r: (R.upperArm - 0.005) * L, color: rig.skin },
      ],
      { start: 'dome' },
    ),
    8,
  );
  return lump;
}

/** An elbow ball, a forearm tapering to the wrist, and a smooth ball of a hand over the hood. */
function forearmLump(rig: RoundRig): Lump {
  const lump = new Lump();
  const L = rig.limb;
  const R = LIMB_RADIUS;
  ball(lump, at(0, 0, 0), (R.upperArm - 0.004) * L, rig.skin, 8);
  lump.loft(
    tubeRings(at(0, 0, 0), at(0, -FOREARM, 0), [
      { t: 0, r: R.forearm * L, color: rig.skin },
      { t: 0.25, r: (R.forearm + 0.002) * L, color: rig.skin },
      { t: 1, r: R.forearmWrist * L, color: rig.skin },
    ]),
    8,
  );
  // The hand: a sphere about 9 cm across, the bar passing through its centre.
  const h = 0.045 * rig.hand;
  lump.loft(blobRings(at(0, -FOREARM, 0), [h, h, h], 6, rig.skin), 8);
  return lump;
}

function thighLump(kit: Kit, rig: RoundRig): Lump {
  const lump = new Lump();
  const L = rig.limb;
  const R = LIMB_RADIUS;
  // Muscle, not a pipe: 17 cm thick at the top, a fuller front (the quad) a third of the way down,
  // tapering to 11 above the knee. The shorts end in a clean cuff on the mid-thigh: a lip, then skin.
  // The top is a cone that sits inside the pelvis. Radii are [front-back, side to side].
  lump.loft(
    tubeRings(
      at(0, 0, 0),
      at(0, -rig.thigh, 0),
      [
        { t: 0, r: [(R.thigh + 0.003) * L, R.thigh * L], color: kit.shorts },
        { t: 0.3, r: [(R.thigh + 0.008) * L, (R.thigh - 0.004) * L], color: kit.shorts },
        { t: 0.55, r: [0.07 * L, 0.066 * L], color: kit.shorts },
        { t: 0.575, r: [0.065 * L, 0.061 * L], color: rig.skin },
        { t: 1, r: [R.thighKnee * L, R.thighKnee * L], color: rig.skin },
      ],
      { start: 'shallow' },
    ),
    8,
  );
  return lump;
}

function shinLump(rig: RoundRig): Lump {
  const lump = new Lump();
  const L = rig.limb;
  const R = LIMB_RADIUS;
  ball(lump, at(0, 0, 0), (R.thighKnee + 0.003) * L, rig.skin, 8);
  lump.loft(
    tubeRings(at(0, 0, 0), at(0, -rig.shin, 0), [
      { t: 0, r: R.thighKnee * L, color: rig.skin },
      { t: 0.28, r: [R.calf * L, R.calf * L], color: rig.skin },
      // White socks to mid-calf: 15 cm of sock.
      { t: 0.64, r: 0.042 * L, color: rig.skin },
      { t: 0.66, r: (0.042 + 0.002) * L, color: SOCK },
      { t: 1, r: SOCK_R * L * (R.ankle / 0.035), color: SOCK },
    ]),
    8,
  );
  return lump;
}

/**
 * A white road shoe in its own space: origin at the ankle, toe toward -z. About 28 cm long and
 * 10.5 cm across at the ball, with a rounded heel cup, a collar the sock goes into, a rounded toe
 * box and a thin dark sole.
 */
function shoeLump(rig: RoundRig): Lump {
  const lump = new Lump();
  const k = rig.shoe;
  const color = (a: number): number => (Math.sin(a) < -0.8 ? SOLE : SHOE);
  const ring = (z: number, y: number, rx: number, ry: number): Ring => ({
    // The shoe is 28 cm long with the sole 8 cm under the ankle: the rings below are drawn a little
    // long and tall, scaled to fit.
    c: at(0, y * k * 0.85, z * k * 0.889),
    u: at(rx * k, 0, 0),
    v: at(0, ry * k * 0.9, 0),
    // A pole is one point: it takes the upper color, not the sole's.
    color: rx === 0 ? SHOE : color,
  });
  lump.loft(
    [
      ring(0.09, -0.05, 0, 0),
      ring(0.078, -0.05, 0.036, 0.048),
      ring(0.04, -0.035, 0.054, 0.07),
      ring(-0.02, -0.05, 0.056, 0.06),
      ring(-0.09, -0.068, 0.054, 0.04),
      ring(-0.16, -0.075, 0.046, 0.032),
      ring(-0.21, -0.078, 0.028, 0.024),
      ring(-0.225, -0.078, 0, 0),
    ],
    8,
  );
  return lump;
}

const quatFromDown = (dir: Vector3): Quaternion =>
  new Quaternion().setFromUnitVectors(new Vector3(0, -1, 0), dir.clone().normalize());

/** How a rider sits, by effort and grip: pitch change from the scene's, the slide forward, the rise. */
function seat(posture?: Posture): { pitch: number; slide: number; rise: number } {
  const effort = posture?.effort ?? 'cruising';
  // The scene tips the torso to -0.95 on the hoods (back about 35 degrees above horizontal) and,
  // winding up, to -1.26 with a lift. With real arm and torso lengths these bring the back to about
  // 33 degrees above horizontal on the hoods, 28 working, 22 on the rivet and in the drops, and
  // 30 out of the saddle.
  let pitch = 0.055;
  let slide = 0;
  let rise = 0;
  if (effort === 'working') {
    pitch = -0.03;
    slide = 0.03;
  }
  if (effort === 'rivet') {
    pitch = -0.1;
    slide = 0.04;
  }
  if (posture?.grip === 'drops') {
    pitch = -0.085;
    slide = Math.max(slide, 0.03);
  }
  if (posture?.windUp) {
    pitch = 0.31;
    slide = 0.05;
    rise = 0.04;
  }
  return { pitch, slide, rise };
}

export function buildRoundBody(life: Kit, style = 0): RoundBody {
  const rig = rigFor(style);
  const kit: Kit = {
    jersey: bolder(life.jersey, rig.style),
    shorts: bolder(life.shorts, rig.style),
    helmet: bolder(life.helmet, rig.style),
  };
  const lean = new Group();

  // The bike, built at life size in a group scaled with the legs (the feet still reach the pedals).
  const bike = new Group();
  bike.scale.setScalar(rig.bike);
  lean.add(bike);
  mesh(frameMesh(rig.tube), bike, 'frame', rig.style);
  const wheels: [Group, Group] = [
    wheelGroup(REAR_AXLE[1], rig.tire, rig.style),
    wheelGroup(FRONT_AXLE[1], rig.tire, rig.style),
  ];
  bike.add(wheels[0], wheels[1]);
  const crank = new Group();
  crank.position.set(0, BRACKET[0], BRACKET[1]);
  mesh(crankLump(rig.tube), crank, 'crank', rig.style);
  bike.add(crank);
  const pedals: [Object3D, Object3D] = [new Object3D(), new Object3D()];
  lean.add(...pedals);

  // The rider's body, and the head on its own pivot so it can stay level.
  const torso = new Group();
  torso.position.copy(rig.torso);
  torso.rotation.x = TORSO_PITCH;
  const bodyMesh = mesh(bodyLump(kit, rig), torso, 'body', rig.style);
  const head = new Group();
  head.position.set(0, rig.headPivot, HEAD_Z);
  head.scale.setScalar(rig.head);
  mesh(headLump(kit, rig), head, 'head', rig.style);
  torso.add(head);
  lean.add(torso);

  const sides = [-1, 1] as const;
  const armGeometry = { upper: upperArmLump(kit, rig).build(), fore: forearmLump(rig).build() };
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
    shin: shinLump(rig).build(),
    shoe: shoeLump(rig).build(),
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
      const leg = solveLeg(
        hipPoint,
        [py + ANKLE_UP * rig.ankle, pz + ANKLE_BACK * rig.ankle],
        rig.thigh,
        rig.shin,
      );
      const hip = hips[index]!;
      const knee = knees[index]!;
      const ankle = ankles[index]!;
      hip.position.set(side * rig.hipX, hipPoint[0], hipPoint[1]);
      // Cornering: the inside knee points out a little.
      const out = side === leaned ? side * 0.05 : 0;
      const kneePos = new Vector3(side * rig.hipX + out, leg.knee[0], leg.knee[1]);
      const anklePos = new Vector3(side * rig.hipX, leg.ankle[0], leg.ankle[1]);
      hip.quaternion.copy(quatFromDown(kneePos.clone().sub(hip.position)));
      knee.position.copy(kneePos);
      knee.quaternion.copy(quatFromDown(anklePos.clone().sub(kneePos)));
      ankle.position.copy(anklePos);
      // Toe a little down at the bottom of the stroke (heel up), up at the top.
      ankle.rotation.set(0.1 * Math.cos(a), 0, 0);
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

  const placeArms = (grip: 'hoods' | 'drops'): void => {
    const reach = UPPER_ARM + FOREARM - 0.004;
    const shoulderOf = (side: number): Vector3 => shoulderLocal(side).applyMatrix4(torso.matrix);
    torso.updateMatrix();
    // The hands stay on the bar. If a shoulder is too far from its grip, the torso comes forward.
    let excess = 0;
    const mid = new Vector3();
    const gripMid = new Vector3();
    for (const side of sides) {
      const g = new Vector3(...gripFor(side, grip));
      excess = Math.max(excess, shoulderOf(side).distanceTo(g) - reach);
      mid.add(shoulderOf(side));
      gripMid.add(g);
    }
    if (excess > 0) {
      torso.position.addScaledVector(gripMid.sub(mid).normalize(), excess);
      torso.updateMatrix();
    }
    sides.forEach((side, i) => {
      const shoulder = shoulderOf(side);
      const target = gripFor(side, grip);
      const arm = solveArm([shoulder.x, shoulder.y, shoulder.z], target, UPPER_ARM, FOREARM, [
        side * (0.02 + 0.9 * rig.style),
        -1,
        0.1,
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
    lastBase = base;
    lastOut = torso.rotation.x;
    // The pelvis and the hips move together: forward on the saddle nose, up out of the saddle,
    // and the legs are solved again from the new hip.
    torso.position.set(0, rig.torso.y + rise, rig.torso.z - slide);
    placeArms(drops ? 'drops' : 'hoods');
    // The head stays level, a few degrees below it, looking up the road however flat the back is.
    head.rotation.x = -torso.rotation.x + 0.07;
    placeLegs(angle, posture, rise, slide);
    crank.rotation.x = -angle;
    wheels[0].rotation.x = -angle * WHEEL_PER_CRANK;
    wheels[1].rotation.x = -angle * WHEEL_PER_CRANK;
  };
  pedal(0);
  torso.rotation.x = TORSO_PITCH;
  torso.position.copy(rig.torso);
  lastOut = Number.NaN;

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
          ball: (LIMB_RADIUS.upperArm + 0.004) * rig.limb,
          radii: [(LIMB_RADIUS.upperArm + 0.004) * rig.limb],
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
      toCamera.subVectors(camera.getWorldPosition(new Vector3()), toCamera).normalize();
      // Seen within about 8 degrees of edge-on, a flat face is a column of flickering pixels.
      face.visible = Math.abs(wheelNormal.dot(toCamera)) > 0.14;
    }
  };

  return {
    rig,
    lean,
    torso,
    legs: [legMeshes[0]!, legMeshes[1]!],
    joints: {
      pedals,
      ankles: [ankles[0]!, ankles[1]!],
      knees: [knees[0]!, knees[1]!],
      hands: [hands[0]!, hands[1]!],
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
