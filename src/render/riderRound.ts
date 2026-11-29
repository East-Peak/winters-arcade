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
const SADDLE_LENGTH = 0.27;
const STEERER_TOP: [number, number] = [
  HEAD_TUBE_TOP[0] + 0.025 * Math.sin(HEAD_ANGLE),
  HEAD_TUBE_TOP[1] + 0.025 * Math.cos(HEAD_ANGLE),
];
const BAR_CLAMP = side(0.49, 0.585);
const BAR_HALF_WIDTH = 0.21;
/** The tube along which a point moves `t` metres from the head tube top toward its bottom. */
const alongHeadTube = (t: number): [number, number] => [
  HEAD_TUBE_TOP[0] - t * Math.sin(HEAD_ANGLE),
  HEAD_TUBE_TOP[1] - t * Math.cos(HEAD_ANGLE),
];
const TOP_TUBE_FRONT = alongHeadTube(0.03);
const TOP_TUBE_REAR: [number, number] = [
  SEAT_TUBE_TOP[0] - 0.005 * Math.sin(SEAT_ANGLE),
  SEAT_TUBE_TOP[1] + 0.005 * Math.cos(SEAT_ANGLE),
];
export const TUBE_RADIUS = { down: 0.0225, top: 0.0175, seat: 0.0175, stay: 0.009, fork: 0.0125 };

/** The hip joint, about 9 cm above the saddle top and 2 cm forward of its middle. */
export const HIP: Point = [SADDLE_TOP[0] + 0.09, SADDLE_TOP[1] - 0.02];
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
const SHOULDER_X = 0.195; // shoulder joints 0.39 apart
const SHOULDER_Y = 0.5; // hip joint to shoulder joint
const HIP_X = 0.09; // hip joints 0.18 apart

/**
 * The drop bar in the side plane (y, z), left to right: from the clamp the tops run forward to the
 * brake hood (where the hands rest), a short run down and forward, a bend of about 115 degrees at
 * a 6 cm radius through "down" to "rearward", then a straight 8 cm drop that ends open. Reach is
 * 8 cm past the clamp and the drop is about 12.5 cm.
 */
function barPath(): { points: [number, number][]; hood: [number, number]; drop: [number, number] } {
  const points: [number, number][] = [
    [BAR_CLAMP[0], BAR_CLAMP[1]],
    [BAR_CLAMP[0] + 0.02, BAR_CLAMP[1] - 0.08],
    [BAR_CLAMP[0] + 0.03, BAR_CLAMP[1] - 0.14],
  ];
  // A heading is the angle of the direction (dz, dy) = (cos, sin): 0 points rearward, 180 forward,
  // 270 straight down. The bar leaves the hood forward-and-down at 235 and ends at 350.
  let [y, z] = points[points.length - 1]!;
  let heading = (235 * Math.PI) / 180;
  const run = (len: number): void => {
    z += Math.cos(heading) * len;
    y += Math.sin(heading) * len;
    points.push([y, z]);
  };
  run(0.025);
  const radius = 0.06;
  const turn = (115 * Math.PI) / 180;
  const steps = 4;
  for (let i = 0; i < steps; i++) {
    const a0 = heading;
    const a1 = heading + turn / steps;
    z += radius * (Math.sin(a1) - Math.sin(a0));
    y += radius * (-Math.cos(a1) + Math.cos(a0));
    heading = a1;
    points.push([y, z]);
  }
  run(0.08);
  const hood: [number, number] = [
    (points[1]![0] + points[2]![0]) / 2,
    (points[1]![1] + points[2]![1]) / 2,
  ];
  const last = points[points.length - 1]!;
  const before = points[points.length - 2]!;
  const drop: [number, number] = [(last[0] + before[0]) / 2, (last[1] + before[1]) / 2];
  return { points, hood, drop };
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
  steererTop: STEERER_TOP,
  barClamp: BAR_CLAMP,
  barWidth: BAR_HALF_WIDTH * 2,
  saddleTop: SADDLE_TOP,
  saddleLength: SADDLE_LENGTH,
  rearAxle: REAR_AXLE,
  frontAxle: FRONT_AXLE,
  bottomBracket: BRACKET,
  /** The bar's hood and drop grips [y, z], and how far the bar drops from hood to the lowest point. */
  hood: BAR.hood,
  dropGrip: BAR.drop,
  barDrop: BAR.points[2]![0] - Math.min(...BAR.points.map((p) => p[0])),
  barReach: BAR_CLAMP[1] - Math.min(...BAR.points.map((p) => p[1])),
};

/** Where the hands go, in lean space for the right side: the ball sits on the bar, which runs through it. */
export const GRIPS = {
  hoods: [BAR_HALF_WIDTH, BAR.hood[0], BAR.hood[1]] as Vec3,
  drops: [BAR_HALF_WIDTH, BAR.drop[0], BAR.drop[1]] as Vec3,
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
    headPivot: lerp(0.61, 0.5, s) * T + 0.115 * head,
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

const SOCK = 0xeee6d2;
const SHOE = 0xfbfbf8;
const SOLE = 0x2a2931;
const HAIR = 0x3a281c;
const GLASSES = 0x121118;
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
export function ball(lump: Lump, center: V3, r: number, color: number, sides = 6): void {
  lump.loft(blobRings(center, [r, r, r], 2, color), sides);
}

// ---------------------------------------------------------------- textures

let spokePixels: Uint8Array | null = null;

/** A wheel face drawn into a small texture: a rim ring, sixteen spokes, a hub. No image file. */
function spokeTexture(): DataTexture {
  const size = 64;
  if (!spokePixels) {
    spokePixels = new Uint8Array(size * size * 4);
    const rim = new Color(PALETTE.post);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const dx = x + 0.5 - size / 2;
        const dy = y + 0.5 - size / 2;
        const r = Math.hypot(dx, dy) / (size / 2);
        const a = Math.atan2(dy, dx);
        const spokes = 8; // lines through the hub: sixteen spokes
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

const RIM = 0.055;

function wheelGroup(z: number, fat = 1, style = 0): Group {
  // `fat` thickens the tire's cross-section (the arcade bike's balloon tires).
  const rim = RIM * fat;
  const group = new Group();
  group.position.set(0, WHEEL_R, z);
  const tire = new Lump();
  // A deep dark rim with the tire on it, turned about the axle: a broad band with rounded shoulders.
  const section = (x: number, r: number): Ring => ({
    c: at(x, 0, 0),
    u: at(0, r, 0),
    v: at(0, 0, r),
    color: PALETTE.tire,
  });
  tire.loft(
    [
      section(-0.016 * fat, WHEEL_R - rim),
      section(-0.021 * fat, WHEEL_R - 0.006),
      section(0.021 * fat, WHEEL_R - 0.006),
      section(0.016 * fat, WHEEL_R - rim),
    ],
    24,
  );
  mesh(tire, group, 'tire', style);
  const face = new Mesh(
    new CircleGeometry(WHEEL_R - rim, 24).rotateY(Math.PI / 2),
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
  rod(lump, bracket, headBottom, T.down * k, f, 6); // down tube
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
  rod(lump, seatTop, v(postTop), T.stay * 1.3 * k, f, 4); // seatpost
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
  for (const x of [-BAR_HALF_WIDTH, BAR_HALF_WIDTH]) {
    // One smooth loft along the curve; the hood is thicker where the hand rests.
    const pts = BAR.points;
    const rings: Ring[] = pts.map(([y, z], i) => {
      const next = pts[Math.min(pts.length - 1, i + 1)]!;
      const prev = pts[Math.max(0, i - 1)]!;
      const dy = next[0] - prev[0];
      const dz = next[1] - prev[1];
      const len = Math.hypot(dy, dz) || 1;
      const r = (i === 1 || i === 2 ? 0.019 : 0.0125) * k;
      // The ring lies across the bar: u along x, v perpendicular in the side plane.
      return {
        c: at(x, y, z),
        u: at(r, 0, 0),
        v: at(0, (dz / len) * r, (-dy / len) * r),
        color: TAPE,
      };
    });
    lump.loft(rings, 6);
    // The brake hood: a small upright body at the front top for the hand to wrap.
    lump.loft(
      blobRings(
        at(x, BAR.hood[0] + 0.022, BAR.hood[1] - 0.012),
        [0.02 * k, 0.042 * k, 0.05 * k],
        3,
        PALETTE.bike,
      ),
      8,
    );
  }
  // Saddle: a long flattened oval, nose forward.
  lump.loft(
    blobRings(
      at(0, SADDLE_TOP[0] - 0.025, SADDLE_TOP[1]),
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

const SOCK_R = 0.035;

/** Shading falloff: how dark a shade factor goes, flattened as the style rises. */
const fall = (f: number, style: number): number => 1 - (1 - f) * (1 - 0.5 * style);

/**
 * The torso's cross-sections, bottom to top: y, half-width, half-depth, and the centre's z. The
 * back surface (z + depth) stays nearly one straight line from hip to shoulder; the chest and
 * belly fall away in front of it. Life proportions: shoulders about 40 cm, chest depth about 22.
 */
const TORSO: readonly [number, number, number, number][] = [
  [-0.02, 0.125, 0.09, 0.0],
  [0.0, 0.13, 0.09, 0.0],
  [0.2, 0.12, 0.095, 0.01],
  [0.36, 0.165, 0.11, -0.01],
  [0.5, 0.2, 0.09, 0.005],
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
  const ring = (y: number, rx: number, rz: number, cz: number, color: Ring['color']): Ring => ({
    c: at(0, y > 0 ? y * rig.torsoLen : y, cz),
    u: at(rx * chunkAt(y, rig).x, 0, 0),
    v: at(0, 0, rz * chunkAt(y, rig).z),
    color,
  });
  const T = TORSO;
  lump.loft(
    [
      ring(-0.06, 0, 0, 0, kit.shorts),
      ring(-0.04, 0.095, 0.072, 0.01, kit.shorts),
      ring(T[0]![0], T[0]![1], T[0]![2], T[0]![3], kit.shorts),
      // Toy: a hem stripe in the helmet color around the jersey's bottom edge, to read at distance.
      ...(rig.style > 0
        ? [
            ring(T[1]![0], T[1]![1], T[1]![2], T[1]![3], kit.helmet),
            ring(0.05, T[1]![1], T[1]![2], T[1]![3], kit.helmet),
            ring(0.065, T[1]![1], T[1]![2], T[1]![3], kit.jersey),
          ]
        : [ring(T[1]![0], T[1]![1], T[1]![2], T[1]![3], kit.jersey)]),
      ring(T[2]![0], T[2]![1], T[2]![2], T[2]![3], panel(flat)),
      ring(T[3]![0], T[3]![1], T[3]![2], T[3]![3], panel(back)),
      ring(T[4]![0], T[4]![1], T[4]![2], T[4]![3], back),
      ring(0.54, 0.11, 0.065, 0.03, back),
      ring(0.575, 0, 0, 0.03, back),
    ],
    8,
  );

  // The classic three-pocket band across the low back: three equal upright pockets sharing a
  // seam, a top edge line, darker than the jersey, lying flat on the cloth. The seams and the
  // top edge are dark enough to read from the chase camera at 540 lines.
  const cols = [-0.8, -0.3, -0.24, 0.24, 0.3, 0.8];
  // Taller at toy so the three pockets read at chase distance (the rows are in torso-table units).
  const rows =
    rig.style > 0
      ? [0.07, 0.07 + 0.2 * (1 + 0.6 * rig.style), 0.07 + 0.2 * (1 + 0.6 * rig.style) + 0.02]
      : [0.012, 0.15, 0.163];
  const grid: V3[][] = rows.map((y) => {
    const { rx, rz, cz } = torsoAxes(y, rig);
    return cols.map((u) => {
      const x = u * 0.7071 * rx;
      // The octagon's back: from the vertex at 135 degrees through 90 to 45.
      const z = cz + rz * (1 - 0.2929 * Math.abs(u));
      return at(x, y * rig.torsoLen, z + 0.004);
    });
  });
  const pocket = shade(jersey, fall(0.7, rig.style));
  const seam = shade(jersey, fall(0.28, rig.style));
  lump.patch(grid, (r, c) => (r === 1 || c === 1 || c === 3 ? seam : pocket));

  // Neck: from inside the torso up to the head's pivot (shorter as the head grows).
  lump.loft(
    tubeRings(at(0, 0.45 * rig.torsoLen, 0.02), at(0, rig.headPivot, 0.075), [
      { t: 0, r: 0.062 * rig.limb, color: skin },
      { t: 1, r: 0.05 * rig.limb, color: skin },
    ]),
    8,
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
  // Wrap sunglasses: a proper shield across the upper face, wrapping round to both temples.
  const shield = (y: number, rx: number, rz: number): Ring => ({
    c: at(0, y, 0),
    u: at(rx, 0, 0),
    v: at(0, 0, rz),
    color: (a) =>
      Math.abs((((a * 180) / Math.PI - 270 + 540) % 360) - 180) < 78 ? GLASSES : hairOrSkin(y)(a),
  });
  lump.loft([shield(0.046, 0.0805, 0.0975), shield(-0.012, 0.0815, 0.0985)], 12);
  // The helmet: a smooth dome that hugs the skull, front rim above the brows, back rim low,
  // sides above the ears; three dark vent slots front to back on top.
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
    const slot = ringIndex > 0 && [0, 180, 270, 90].some((deg) => near(a, deg, 14));
    return slot ? shade(kit.helmet, fall(0.35, style)) : kit.helmet;
  };
  const dome = blobRings(at(0, 0.02, 0.004), [0.1, 0.115, 0.12], 3, kit.helmet, 0, Math.PI * 0.5);
  dome.forEach((r, i) => (r.color = vents(i)));
  lump.loft(dome, 8, new Matrix4().makeRotationX(0.3));
  return lump;
}

/** A sleeve to above the elbow, then skin; a ball at the shoulder inside the jersey. */
function upperArmLump(kit: Kit, rig: RoundRig): Lump {
  const lump = new Lump();
  const L = rig.limb;
  ball(lump, at(0, 0, 0), 0.056 * L, kit.jersey, 8);
  lump.loft(
    tubeRings(at(0, 0, 0), at(0, -UPPER_ARM, 0), [
      { t: 0, r: 0.05 * L, color: kit.jersey },
      { t: 0.3, r: 0.052 * L, color: kit.jersey },
      { t: 0.62, r: 0.047 * L, color: kit.jersey },
      { t: 0.65, r: 0.045 * L, color: rig.skin },
      { t: 1, r: 0.04 * L, color: rig.skin },
    ]),
    8,
  );
  return lump;
}

/** An elbow ball, a forearm tapering to the wrist, and a smooth ball of a hand over the hood. */
function forearmLump(rig: RoundRig): Lump {
  const lump = new Lump();
  const L = rig.limb;
  ball(lump, at(0, 0, 0), 0.047 * L, rig.skin, 8);
  lump.loft(
    tubeRings(at(0, 0, 0), at(0, -FOREARM, 0), [
      { t: 0, r: 0.045 * L, color: rig.skin },
      { t: 0.25, r: 0.044 * L, color: rig.skin },
      { t: 1, r: 0.03 * L, color: rig.skin },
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
  // Muscle, not a pipe: 9 cm at the top, a fuller front (the quad) a third of the way down, then
  // tapering to 6 at the knee. The shorts end in a clean cuff on the mid-thigh: a lip, then skin.
  // The top is a cone that sits inside the pelvis. Radii are [front-back, side to side].
  lump.loft(
    tubeRings(
      at(0, 0, 0),
      at(0, -rig.thigh, 0),
      [
        { t: 0, r: [0.092 * L, 0.09 * L], color: kit.shorts },
        { t: 0.3, r: [0.1 * L, 0.088 * L], color: kit.shorts },
        { t: 0.55, r: [0.082 * L, 0.073 * L], color: kit.shorts },
        { t: 0.575, r: [0.072 * L, 0.066 * L], color: rig.skin },
        { t: 1, r: [0.058 * L, 0.058 * L], color: rig.skin },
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
  ball(lump, at(0, 0, 0), 0.06 * L, rig.skin, 8);
  lump.loft(
    tubeRings(at(0, 0, 0), at(0, -rig.shin, 0), [
      { t: 0, r: 0.052 * L, color: rig.skin },
      { t: 0.3, r: [0.056 * L, 0.056 * L], color: rig.skin },
      { t: 0.72, r: 0.038 * L, color: rig.skin },
      { t: 0.74, r: (SOCK_R + 0.002) * L, color: SOCK },
      { t: 1, r: SOCK_R * L, color: SOCK },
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
  let pitch = -0.045;
  let slide = 0;
  let rise = 0;
  if (effort === 'working') {
    pitch = -0.13;
    slide = 0.03;
  }
  if (effort === 'rivet') {
    pitch = -0.2;
    slide = 0.04;
  }
  if (posture?.grip === 'drops') {
    pitch = -0.2;
    slide = Math.max(slide, 0.03);
  }
  if (posture?.windUp) {
    pitch = 0.21;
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
  head.position.set(0, rig.headPivot, 0.075);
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

  const gripFor = (side: number, grip: 'hoods' | 'drops'): Vec3 => {
    const g = rig.grips[grip];
    return [side * g[0], g[1], g[2]];
  };

  const placeArms = (grip: 'hoods' | 'drops'): void => {
    const reach = UPPER_ARM + FOREARM - 0.004;
    const shoulderOf = (side: number): Vector3 =>
      new Vector3(side * SHOULDER_X * rig.chunkX, SHOULDER_Y * rig.torsoLen, 0).applyMatrix4(
        torso.matrix,
      );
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
        side * (0.5 + 0.6 * rig.style),
        -1,
        0.2,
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
    head.rotation.x = -torso.rotation.x - 0.1;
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
          a: toLean(
            torso,
            new Vector3(side * SHOULDER_X * rig.chunkX, SHOULDER_Y * rig.torsoLen, 0),
          ),
          b: toLean(upperArms[i]!, new Vector3()),
          ball: 0.056 * rig.limb,
          radii: [0.052 * rig.limb],
        },
        {
          name: `${name} elbow`,
          a: toLean(upperArms[i]!, new Vector3(0, -UPPER_ARM, 0)),
          b: toLean(foreArms[i]!, new Vector3()),
          ball: 0.047 * rig.limb,
          radii: [0.04 * rig.limb, 0.045 * rig.limb],
        },
        {
          name: `${name} wrist`,
          a: toLean(foreArms[i]!, new Vector3(0, -FOREARM, 0)),
          b: toLean(hands[i]!, new Vector3()),
          ball: 0.045 * rig.hand,
          radii: [0.03 * rig.limb],
        },
        {
          name: `${name} hip`,
          a: toLean(hips[i]!, new Vector3()),
          b: toLean(hips[i]!, new Vector3()),
          ball: 0.092 * rig.limb,
          radii: [0.092 * rig.limb],
        },
        {
          name: `${name} knee`,
          a: toLean(hips[i]!, new Vector3(0, -rig.thigh, 0)),
          b: toLean(knees[i]!, new Vector3()),
          ball: 0.06 * rig.limb,
          radii: [0.058 * rig.limb, 0.052 * rig.limb],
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
