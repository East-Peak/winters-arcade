import {
  CircleGeometry,
  Color,
  DataTexture,
  DoubleSide,
  Group,
  LinearFilter,
  Matrix4,
  Mesh,
  MeshLambertMaterial,
  Object3D,
  Quaternion,
  RGBAFormat,
  SRGBColorSpace,
  UnsignedByteType,
  Vector3,
} from 'three';
import { pedalPoint, solveArm, solveLeg, type Point, type Vec3 } from './legIk';
import { blobRings, Lump, tubeRings, type Ring, type Stop, type V3 } from './lump';
import { PALETTE } from './palette';
import type { Posture } from './view';

/** The rider's rig, in the lean group's space (x right, y up, forward is -z). */
export const HIP: Point = [1.02, 0.14];
export const BRACKET: Point = [0.31, 0.02];
export const CRANK = 0.17;
export const THIGH = 0.43;
export const SHIN = 0.43;
export const UPPER_ARM = 0.3;
export const FOREARM = 0.27;
const HIP_X = 0.095;
const PEDAL_X = HIP_X + 0.012;
/** The ankle sits this far above and behind the pedal axle (the ball of the foot is on the axle). */
const ANKLE_UP = 0.11;
const ANKLE_BACK = 0.12;
/** The wheels turn this many times as fast as the crank: cosmetic, kept low so spokes do not alias. */
const WHEEL_PER_CRANK = 1.5;

const TORSO_POSITION = new Vector3(0, 1.04, 0.14);
const TORSO_PITCH = -0.95;
/** The most the pelvis may lift off the saddle: the legs hang from fixed hips, so no more than they reach. */
const MAX_RISE = 0.06;
/** Bulk: the round rider is drawn a little fuller than life so the bunch reads from the chase camera. */
const LIMB = 1.45;
const WIDTH = 1.3;
const DEPTH = 1.8;
const SHOULDER_X = 0.25;
const SHOULDER_Y = 0.575;

/** Where the hands go, in lean space, per side sign: on the brake hoods, or down in the drops. */
export const GRIPS = {
  hoods: [0.2, 0.935, -0.535] as Vec3,
  drops: [0.2, 0.775, -0.56] as Vec3,
};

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
  lean: Group;
  torso: Group;
  legs: readonly [Mesh, Mesh];
  joints: RoundJoints;
  pedal: (angle: number, posture?: Posture) => void;
}

interface Kit {
  jersey: number;
  shorts: number;
  helmet: number;
}

const shade = (hex: number, f: number): number => {
  const c = new Color().setHex(hex, SRGBColorSpace);
  const out = new Color(c.r * f, c.g * f, c.b * f);
  return out.getHex(SRGBColorSpace);
};

const material = (): MeshLambertMaterial =>
  new MeshLambertMaterial({ vertexColors: true, flatShading: false });

const at = (x: number, y: number, z: number): V3 => [x, y, z];

/** A limb's stops, fuller by the bulk factor. */
const fat = (stops: Stop[]): Stop[] =>
  stops.map((s) => ({
    ...s,
    r: typeof s.r === 'number' ? s.r * LIMB : ([s.r[0] * LIMB, s.r[1] * LIMB] as const),
  }));

/** A thin round tube between two points, for frame and bars. */
function rod(lump: Lump, a: V3, b: V3, r: number, color: number, sides = 5): void {
  lump.loft(
    tubeRings(a, b, [
      { t: 0, r, color },
      { t: 1, r, color },
    ]),
    sides,
  );
}

function mesh(lump: Lump, parent: Object3D, name?: string): Mesh {
  const m = new Mesh(lump.build(), material());
  if (name) m.name = name;
  parent.add(m);
  return m;
}

/** A joint ball: a rounded blob that closes the gap where two segments meet at an angle. */
function ball(lump: Lump, center: V3, r: number, color: number, sides = 6): void {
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
  texture.minFilter = LinearFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return texture;
}

// ---------------------------------------------------------------- the bike

const WHEEL_R = 0.35;
const RIM = 0.06;
const WHEEL_Z = 0.52;

function wheelGroup(z: number): Group {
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
      section(-0.016, WHEEL_R - RIM),
      section(-0.021, WHEEL_R - 0.006),
      section(0.021, WHEEL_R - 0.006),
      section(0.016, WHEEL_R - RIM),
    ],
    9,
  );
  mesh(tire, group, 'tire');
  const face = new Mesh(
    new CircleGeometry(WHEEL_R - RIM, 8).rotateY(Math.PI / 2),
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

/**
 * The drop bar in the side plane (y, z), from the tops: forward to the brake hoods, round the
 * front of the curve, down and back in a C, ending in a drop section that points rearward.
 */
const BAR_PATH: readonly [number, number][] = [
  [0.915, -0.45],
  [0.93, -0.53],
  [0.92, -0.585],
  [0.865, -0.62],
  [0.795, -0.6],
  [0.75, -0.53],
  [0.745, -0.43],
];
/** Bar tube radius at each point: a thicker hood where the hands rest. */
const BAR_RADIUS = [0.013, 0.019, 0.019, 0.013, 0.013, 0.013, 0.013];

function frameMesh(): Lump {
  const f = PALETTE.bike;
  const lump = new Lump();
  const seatTop = at(0, 0.9, 0.07);
  const headTop = at(0, 0.88, -0.37);
  const headBottom = at(0, 0.77, -0.4);
  const bracket = at(0, BRACKET[0], BRACKET[1]);
  rod(lump, seatTop, headTop, 0.019, f, 4); // top tube
  rod(lump, bracket, headBottom, 0.026, f, 5); // down tube
  rod(lump, bracket, seatTop, 0.021, f, 4); // seat tube
  rod(lump, headBottom, headTop, 0.027, f, 4); // head tube
  for (const x of [-1, 1]) {
    rod(lump, at(x * 0.02, 0.86, 0.07), at(x * 0.045, WHEEL_R, WHEEL_Z), 0.012, f, 3); // seat stay
    rod(lump, at(x * 0.02, BRACKET[0], BRACKET[1]), at(x * 0.045, WHEEL_R, WHEEL_Z), 0.014, f, 3); // chain stay
    rod(lump, headBottom, at(x * 0.045, WHEEL_R, -WHEEL_Z), 0.016, f, 3); // fork leg
  }
  rod(lump, headTop, at(0, 0.915, -0.45), 0.017, f, 4); // stem
  rod(lump, at(-0.2, 0.915, -0.45), at(0.2, 0.915, -0.45), 0.013, TAPE, 4); // tops
  for (const x of [-0.2, 0.2]) {
    // One smooth loft along the curve: hood bump, round the front, down and back.
    const rings: Ring[] = BAR_PATH.map(([y, z], i) => {
      const next = BAR_PATH[Math.min(BAR_PATH.length - 1, i + 1)]!;
      const prev = BAR_PATH[Math.max(0, i - 1)]!;
      const dy = next[0] - prev[0];
      const dz = next[1] - prev[1];
      const len = Math.hypot(dy, dz) || 1;
      // The ring lies across the bar: u along x, v perpendicular in the side plane.
      const r = BAR_RADIUS[i]!;
      return {
        c: at(x, y, z),
        u: at(r, 0, 0),
        v: at(0, (dz / len) * r, (-dy / len) * r),
        color: TAPE,
      };
    });
    lump.loft(rings, 3);
  }
  // Saddle: a long flattened oval, nose forward.
  lump.loft(blobRings(at(0, 0.945, 0.12), [0.06, 0.022, 0.14], 2, shade(PALETTE.bike, 1.1)), 6);
  return lump;
}

function crankLump(): Lump {
  const lump = new Lump();
  // Local +y is the angle-0 direction; one arm per side, opposite each other.
  rod(lump, at(-0.075, 0, 0), at(-0.075, CRANK, 0), 0.014, PALETTE.post, 3);
  rod(lump, at(0.075, 0, 0), at(0.075, -CRANK, 0), 0.014, PALETTE.post, 3);
  return lump;
}

// ---------------------------------------------------------------- the rider

/** The torso's cross-sections, bottom to top: y, half-width, half-depth (before bulk). */
const TORSO: readonly [number, number, number][] = [
  [0.0, 0.14, 0.125],
  [0.105, 0.15, 0.13],
  [0.125, 0.152, 0.128],
  [0.3, 0.155, 0.115],
  [0.5, 0.235, 0.15],
  [0.62, 0.26, 0.13],
];

function torsoAxes(y: number): { rx: number; rz: number } {
  for (let i = 0; i + 1 < TORSO.length; i++) {
    const a = TORSO[i]!;
    const b = TORSO[i + 1]!;
    if (y <= b[0]) {
      const t = (y - a[0]) / (b[0] - a[0]);
      return {
        rx: (a[1] + (b[1] - a[1]) * t) * WIDTH,
        rz: (a[2] + (b[2] - a[2]) * t) * DEPTH,
      };
    }
  }
  const last = TORSO[TORSO.length - 1]!;
  return { rx: last[1] * WIDTH, rz: last[2] * DEPTH };
}

/** The body (torso, three-pocket band, neck): one mesh in torso space, no limbs or head. */
function bodyLump(kit: Kit): Lump {
  const lump = new Lump();
  const skin = PALETTE.skin;
  const jersey = kit.jersey;
  const side = shade(jersey, 0.62);
  const back = (a: number): number => (Math.sin(a) > 0.3 ? shade(jersey, 0.96) : jersey);
  const panel =
    (body: (a: number) => number) =>
    (a: number): number =>
      Math.abs(Math.cos(a)) > 0.78 ? side : body(a);
  const flat = (): number => jersey;
  const ring = (y: number, rx: number, rz: number, color: Ring['color']): Ring => ({
    c: at(0, y, 0),
    u: at(rx * WIDTH, 0, 0),
    v: at(0, 0, rz * DEPTH),
    color,
  });
  const T = TORSO;
  lump.loft(
    [
      ring(-0.2, 0, 0, kit.shorts),
      ring(-0.11, 0.115, 0.1, kit.shorts),
      ring(T[0]![0], T[0]![1], T[0]![2], kit.shorts),
      ring(T[2]![0], T[2]![1], T[2]![2], kit.jersey),
      ring(T[3]![0], T[3]![1], T[3]![2], panel(flat)),
      ring(T[4]![0], T[4]![1], T[4]![2], panel(back)),
      ring(T[5]![0], T[5]![1], T[5]![2], back),
      ring(0.7, 0, 0, back),
    ],
    8,
  );

  // The classic three-pocket band across the low back: three equal upright pockets sharing a
  // seam, a top edge line, a little darker than the jersey, lying flat on the cloth.
  const cols = [-0.8, -0.28, -0.24, 0.24, 0.28, 0.8];
  const rows = [0.135, 0.285, 0.298];
  const grid: V3[][] = rows.map((y) => {
    const { rx, rz } = torsoAxes(y);
    return cols.map((u) => {
      const x = u * 0.7071 * rx;
      // The octagon's back: from the vertex at 135 degrees through 90 to 45.
      const z = rz * (1 - 0.2929 * (Math.abs(u) / 1));
      return at(x, y, z + 0.006);
    });
  });
  const pocket = shade(jersey, 0.8);
  const seam = shade(jersey, 0.58);
  lump.patch(grid, (r, c) => (r === 1 ? seam : c === 1 || c === 3 ? seam : pocket));

  // Neck: from inside the torso up into the head.
  lump.loft(
    tubeRings(at(0, 0.56, 0), at(0, 0.87, 0.075), [
      { t: 0, r: 0.08, color: skin },
      { t: 1, r: 0.066, color: skin },
    ]),
    6,
  );
  return lump;
}

/** The head: skull, jaw, nose, wrap sunglasses, a compact helmet hugging the skull. Level frame, -z is the face. */
function headLump(kit: Kit): Lump {
  const lump = new Lump();
  const skin = PALETTE.skin;
  const skull = blobRings(at(0, 0, 0), [0.08, 0.105, 0.098], 3, (a) =>
    Math.sin(a) > 0.45 ? HAIR : skin,
  );
  lump.loft(skull, 8);
  // Jaw and chin, and the nose: a face, not a ball.
  lump.loft(blobRings(at(0, -0.072, -0.05), [0.05, 0.04, 0.05], 2, skin), 5);
  lump.loft(blobRings(at(0, -0.015, -0.1), [0.014, 0.026, 0.02], 2, skin), 4);
  // Wrap sunglasses: a dark band across the eyes only.
  lump.loft(blobRings(at(0, 0.012, -0.075), [0.082, 0.02, 0.034], 2, GLASSES), 6);
  // The helmet: a smooth dome, front rim above the brows, back rim low, sides above the ears.
  const dome = blobRings(
    at(0, 0.012, 0.004),
    [0.1, 0.104, 0.112],
    3,
    (a) => {
      const slot = Math.abs(Math.cos(a * 3)) > 0.96 && Math.sin(a) < 0.6;
      return slot ? shade(kit.helmet, 0.5) : kit.helmet;
    },
    0,
    Math.PI * 0.5,
  );
  const tilt = new Matrix4().makeRotationX(0.3);
  lump.loft(dome, 8, tilt);
  return lump;
}

/** A sleeve to above the elbow, then skin; a ball at the shoulder inside the jersey. */
function upperArmLump(kit: Kit): Lump {
  const lump = new Lump();
  ball(lump, at(0, 0, 0), 0.069 * LIMB, kit.jersey);
  lump.loft(
    tubeRings(
      at(0, 0, 0),
      at(0, -UPPER_ARM, 0),
      fat([
        { t: 0, r: 0.066, color: kit.jersey },
        { t: 0.6, r: 0.056, color: kit.jersey },
        { t: 0.63, r: 0.052, color: PALETTE.skin },
        { t: 1, r: 0.046, color: PALETTE.skin },
      ]),
    ),
    6,
  );
  return lump;
}

/** An elbow ball, a forearm tapering to the wrist, and a round hand over the hood. */
function forearmLump(): Lump {
  const lump = new Lump();
  ball(lump, at(0, 0, 0), 0.049 * LIMB, PALETTE.skin, 5);
  lump.loft(
    tubeRings(
      at(0, 0, 0),
      at(0, -FOREARM, 0),
      fat([
        { t: 0, r: 0.045, color: PALETTE.skin },
        { t: 1, r: 0.03, color: PALETTE.skin },
      ]),
    ),
    6,
  );
  // The hand: a ball about 10 cm across wrapping the hood.
  lump.loft(blobRings(at(0, -FOREARM, 0), [0.052, 0.05, 0.056], 3, PALETTE.skin), 5);
  return lump;
}

function thighLump(kit: Kit): Lump {
  const lump = new Lump();
  // The shorts end in a clean cuff on the mid-thigh: a lip, then bare skin. The top is a cone
  // that sits inside the pelvis.
  lump.loft(
    tubeRings(
      at(0, 0, 0),
      at(0, -THIGH, 0),
      fat([
        { t: 0, r: 0.092, color: kit.shorts },
        { t: 0.55, r: 0.082, color: kit.shorts },
        { t: 0.575, r: 0.07, color: PALETTE.skin },
        { t: 1, r: 0.056, color: PALETTE.skin },
      ]),
      { start: true },
    ),
    6,
  );
  return lump;
}

function shinLump(): Lump {
  const lump = new Lump();
  ball(lump, at(0, 0, 0), 0.059 * LIMB, PALETTE.skin, 5);
  lump.loft(
    tubeRings(
      at(0, 0, 0),
      at(0, -SHIN, 0),
      fat([
        { t: 0, r: 0.056, color: PALETTE.skin },
        { t: 0.7, r: [0.05, 0.058], color: PALETTE.skin },
        { t: 0.72, r: 0.043, color: SOCK },
        { t: 1, r: 0.04, color: SOCK },
      ]),
    ),
    6,
  );
  return lump;
}

/**
 * A white road shoe in its own space: origin at the ankle, toe toward -z. About 28 cm long and
 * 10.5 cm across at the ball, with a heel cup, a collar the sock goes into, a rounded toe box
 * and a thin dark sole.
 */
function shoeLump(): Lump {
  const lump = new Lump();
  const color = (a: number): number => (Math.sin(a) < -0.7 ? SOLE : SHOE);
  const ring = (z: number, y: number, rx: number, ry: number): Ring => ({
    c: at(0, y, z),
    u: at(rx, 0, 0),
    v: at(0, ry, 0),
    color,
  });
  lump.loft(
    [
      ring(0.083, -0.045, 0, 0),
      ring(0.075, -0.045, 0.052, 0.062),
      ring(0.015, -0.03, 0.068, 0.078),
      ring(-0.13, -0.067, 0.054, 0.04),
      ring(-0.2, -0.077, 0.036, 0.03),
      ring(-0.218, -0.078, 0, 0),
    ],
    5,
  );
  return lump;
}

const quatFromDown = (dir: Vector3): Quaternion =>
  new Quaternion().setFromUnitVectors(new Vector3(0, -1, 0), dir.clone().normalize());

export function buildRoundBody(kit: Kit): RoundBody {
  const lean = new Group();

  // The bike.
  mesh(frameMesh(), lean, 'frame');
  const wheels: [Group, Group] = [wheelGroup(WHEEL_Z), wheelGroup(-WHEEL_Z)];
  lean.add(wheels[0], wheels[1]);
  const crank = new Group();
  crank.position.set(0, BRACKET[0], BRACKET[1]);
  mesh(crankLump(), crank, 'crank');
  lean.add(crank);
  const pedals: [Object3D, Object3D] = [new Object3D(), new Object3D()];
  lean.add(...pedals);

  // The rider's body, and the head on its own pivot so it can stay level.
  const torso = new Group();
  torso.position.copy(TORSO_POSITION);
  torso.rotation.x = TORSO_PITCH;
  const bodyMesh = mesh(bodyLump(kit), torso, 'body');
  const head = new Group();
  head.position.set(0, 0.87, 0.075);
  mesh(headLump(kit), head, 'head');
  torso.add(head);
  lean.add(torso);

  const sides = [-1, 1] as const;
  const armGeometry = { upper: upperArmLump(kit).build(), fore: forearmLump().build() };
  const upperArms: Mesh[] = [];
  const foreArms: Mesh[] = [];
  const hands: Object3D[] = [];
  const armMaterial = material();
  for (const _side of sides) {
    void _side;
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
    thigh: thighLump(kit).build(),
    shin: shinLump().build(),
    shoe: shoeLump().build(),
  };
  const legMaterial = material();
  const legMeshes: Mesh[] = [];
  const hips: Group[] = [];
  const knees: Group[] = [];
  const ankles: Group[] = [];
  for (const side of sides) {
    const hip = new Group();
    hip.position.set(side * HIP_X, HIP[0], HIP[1]);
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

  const placeLegs = (angle: number, posture?: Posture): void => {
    const leaned = posture && Math.abs(posture.lean) > 0.12 ? Math.sign(posture.lean) : 0;
    for (const index of [0, 1] as const) {
      const side = sides[index];
      const a = angle + index * Math.PI;
      const [py, pz] = pedalPoint(a, BRACKET, CRANK);
      pedals[index]!.position.set(side * PEDAL_X, py, pz);
      const leg = solveLeg(HIP, [py + ANKLE_UP, pz + ANKLE_BACK], THIGH, SHIN);
      const hip = hips[index]!;
      const knee = knees[index]!;
      const ankle = ankles[index]!;
      // Cornering: the inside knee points out a little.
      const out = side === leaned ? side * 0.05 : 0;
      const kneePos = new Vector3(side * HIP_X + out, leg.knee[0], leg.knee[1]);
      const anklePos = new Vector3(side * HIP_X, leg.ankle[0], leg.ankle[1]);
      hip.quaternion.copy(quatFromDown(kneePos.clone().sub(hip.position)));
      knee.position.copy(kneePos);
      knee.quaternion.copy(quatFromDown(anklePos.clone().sub(kneePos)));
      ankle.position.copy(anklePos);
      // Toe a little down at the bottom of the stroke (heel up), up at the top.
      ankle.rotation.set(0.1 * Math.cos(a), 0, 0);
    }
  };

  const gripFor = (side: number, grip: 'hoods' | 'drops'): Vec3 => {
    const g = GRIPS[grip];
    return [side * g[0], g[1], g[2]];
  };

  const placeArms = (grip: 'hoods' | 'drops'): void => {
    const reach = UPPER_ARM + FOREARM - 0.004;
    const shoulderOf = (side: number): Vector3 =>
      new Vector3(side * SHOULDER_X, SHOULDER_Y, 0).applyMatrix4(torso.matrix);
    torso.updateMatrix();
    // The hands stay on the bar. If a shoulder is too far from its grip, the torso comes forward.
    let excess = 0;
    const mid = new Vector3();
    const gripMid = new Vector3();
    for (const side of sides) {
      excess = Math.max(
        excess,
        shoulderOf(side).distanceTo(new Vector3(...gripFor(side, grip))) - reach,
      );
      mid.add(shoulderOf(side));
      gripMid.add(new Vector3(...gripFor(side, grip)));
    }
    if (excess > 0) {
      torso.position.addScaledVector(gripMid.sub(mid).normalize(), excess);
      torso.updateMatrix();
    }
    sides.forEach((side, i) => {
      const shoulder = shoulderOf(side);
      const target = gripFor(side, grip);
      const arm = solveArm([shoulder.x, shoulder.y, shoulder.z], target, UPPER_ARM, FOREARM, [
        side * 0.5,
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
    // How the rider sits: a longer, flatter back and a slide forward as the effort goes up.
    const effort = posture?.effort ?? 'cruising';
    const drops = posture?.grip === 'drops';
    let pitch = -0.05;
    let slide = 0;
    if (effort === 'working') {
      pitch = -0.17;
      slide = 0.03;
    }
    if (effort === 'rivet') {
      pitch = -0.27;
      slide = 0.06;
    }
    if (posture?.windUp) {
      pitch = 0;
      slide = 0.1;
    }
    if (drops) {
      pitch = Math.min(pitch, -0.37);
      slide = Math.max(slide, 0.04);
    }
    // The scene sets the torso's pitch afresh each frame; called again with nothing in between
    // (a test, a viewer), this must not add the posture twice.
    const base = torso.rotation.x === lastOut ? lastBase : torso.rotation.x;
    torso.rotation.x = base + pitch;
    lastBase = base;
    lastOut = torso.rotation.x;
    torso.position.y = Math.min(torso.position.y, TORSO_POSITION.y + MAX_RISE);
    torso.position.z = TORSO_POSITION.z - slide;
    placeArms(drops ? 'drops' : 'hoods');
    // The head stays level and looks up the road however flat the back is.
    head.rotation.x = -torso.rotation.x + 0.1 + Math.max(0, -torso.rotation.x - 1) * 0.3;
    placeLegs(angle, posture);
    crank.rotation.x = -angle;
    wheels[0].rotation.x = -angle * WHEEL_PER_CRANK;
    wheels[1].rotation.x = -angle * WHEEL_PER_CRANK;
  };
  pedal(0);
  torso.rotation.x = TORSO_PITCH;
  torso.position.copy(TORSO_POSITION);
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
          a: toLean(torso, new Vector3(side * SHOULDER_X, SHOULDER_Y, 0)),
          b: toLean(upperArms[i]!, new Vector3()),
          ball: 0.069 * LIMB,
          radii: [0.066 * LIMB],
        },
        {
          name: `${name} elbow`,
          a: toLean(upperArms[i]!, new Vector3(0, -UPPER_ARM, 0)),
          b: toLean(foreArms[i]!, new Vector3()),
          ball: 0.049 * LIMB,
          radii: [0.046 * LIMB, 0.045 * LIMB],
        },
        {
          name: `${name} wrist`,
          a: toLean(foreArms[i]!, new Vector3(0, -FOREARM, 0)),
          b: toLean(hands[i]!, new Vector3()),
          ball: 0.05,
          radii: [0.03 * LIMB],
        },
        {
          name: `${name} hip`,
          a: toLean(hips[i]!, new Vector3()),
          b: toLean(hips[i]!, new Vector3()),
          ball: 0.092 * LIMB,
          radii: [0.092 * LIMB],
        },
        {
          name: `${name} knee`,
          a: toLean(hips[i]!, new Vector3(0, -THIGH, 0)),
          b: toLean(knees[i]!, new Vector3()),
          ball: 0.059 * LIMB,
          radii: [0.056 * LIMB, 0.056 * LIMB],
        },
        {
          name: `${name} ankle`,
          a: toLean(knees[i]!, new Vector3(0, -SHIN, 0)),
          b: toLean(ankles[i]!, new Vector3()),
          ball: 0.068,
          radii: [0.04 * LIMB],
        },
      );
    });
    return out;
  };

  return {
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
  };
}
