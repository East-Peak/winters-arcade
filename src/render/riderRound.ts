import {
  BufferGeometry,
  Color,
  DataTexture,
  DoubleSide,
  Euler,
  Group,
  LinearFilter,
  LinearMipmapLinearFilter,
  Matrix4,
  Mesh,
  MeshLambertMaterial,
  Quaternion,
  RGBAFormat,
  SRGBColorSpace,
  UnsignedByteType,
  Vector3,
  CircleGeometry,
  type Object3D,
} from 'three';
import { pedalPoint, solveArm, solveLeg, type Point, type Vec3 } from './legIk';
import { blobRings, Lump, tubeRings, type Ring, type Stop, type V3 } from './lump';
import { PALETTE } from './palette';

/** The rider's rig, in the lean group's space (x right, y up, forward is -z). */
export const HIP: Point = [1.02, 0.22];
export const BRACKET: Point = [0.31, 0.02];
export const CRANK = 0.17;
export const THIGH = 0.43;
export const SHIN = 0.43;
const HIP_X = 0.095;
const PEDAL_X = HIP_X + 0.012;
/** The ankle sits this far above and behind the pedal axle (the foot's length behind the ball). */
const ANKLE_UP = 0.085;
const ANKLE_BACK = 0.1;
/** The wheels turn this many times as fast as the crank: cosmetic, kept low so spokes do not alias. */
const WHEEL_PER_CRANK = 1.5;

const TORSO_POSITION = new Vector3(0, 1.04, 0.24);
const TORSO_PITCH = -0.95;
const UPPER_ARM = 0.3;
const FOREARM = 0.27;

const SOCK = 0xf1ede2;
const SHOE = 0x2b2a33;
const GLOVE = 0x1d1b22;
const HAIR = 0x3a281c;
const GLASSES = 0x121118;
const TAPE = 0x1a191f;

export interface RoundJoints {
  pedals: readonly [Object3D, Object3D];
  ankles: readonly [Object3D, Object3D];
  knees: readonly [Object3D, Object3D];
  wheels: readonly [Group, Group];
  crank: Group;
}

export interface RoundBody {
  lean: Group;
  torso: Group;
  legs: readonly [Mesh, Mesh];
  joints: RoundJoints;
  pedal: (angle: number) => void;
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
        const onSpoke = across < 0.9 && r > 0.1 && r < 0.95;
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
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

// ---------------------------------------------------------------- the bike

const WHEEL_R = 0.35;
const TIRE_R = 0.034;
const WHEEL_Z = 0.52;

function wheelGroup(z: number): Group {
  const group = new Group();
  group.position.set(0, WHEEL_R, z);
  const tire = new Lump();
  // A tire turned about the axle: flat tread, rounded shoulders, a bare sidewall inside the rim.
  const section = (x: number, r: number): Ring => ({
    c: at(x, 0, 0),
    u: at(0, r, 0),
    v: at(0, 0, r),
    color: PALETTE.tire,
  });
  tire.loft(
    [
      section(-TIRE_R, WHEEL_R - 2 * TIRE_R),
      section(-TIRE_R * 0.6, WHEEL_R - 0.004),
      section(TIRE_R * 0.6, WHEEL_R - 0.004),
      section(TIRE_R, WHEEL_R - 2 * TIRE_R),
    ],
    12,
  );
  mesh(tire, group, 'tire');
  const face = new Mesh(
    new CircleGeometry(WHEEL_R - 1.6 * TIRE_R, 10).rotateY(Math.PI / 2),
    new MeshLambertMaterial({
      map: spokeTexture(),
      transparent: true,
      alphaTest: 0.02,
      depthWrite: false,
      side: DoubleSide,
    }),
  );
  face.name = 'spokes';
  group.add(face);
  return group;
}

function frameMesh(): Lump {
  const f = PALETTE.bike;
  const lump = new Lump();
  const seatTop = at(0, 0.9, 0.16);
  const headTop = at(0, 0.93, -0.4);
  const headBottom = at(0, 0.8, -0.43);
  const bracket = at(0, BRACKET[0], BRACKET[1]);
  rod(lump, seatTop, headTop, 0.019, f); // top tube
  rod(lump, bracket, headBottom, 0.026, f, 6); // down tube
  rod(lump, bracket, seatTop, 0.021, f); // seat tube
  rod(lump, headBottom, headTop, 0.027, f); // head tube
  for (const x of [-1, 1]) {
    rod(lump, at(x * 0.02, 0.86, 0.16), at(x * 0.045, WHEEL_R, WHEEL_Z), 0.012, f, 3); // seat stay
    rod(lump, at(x * 0.02, BRACKET[0], BRACKET[1]), at(x * 0.045, WHEEL_R, WHEEL_Z), 0.014, f, 3); // chain stay
    rod(lump, headBottom, at(x * 0.045, WHEEL_R, -WHEEL_Z), 0.016, f, 4); // fork leg
  }
  // Stem and drop bars: tops, then a curve forward and down, with a hood where the hand rests.
  rod(lump, headTop, at(0, 0.98, -0.5), 0.017, f);
  rod(lump, at(-0.2, 0.98, -0.5), at(0.2, 0.98, -0.5), 0.014, TAPE, 5);
  for (const x of [-0.2, 0.2]) {
    rod(lump, at(x, 0.98, -0.5), at(x, 0.965, -0.6), 0.016, TAPE, 4);
    rod(lump, at(x, 0.965, -0.6), at(x * 0.97, 0.86, -0.625), 0.014, TAPE, 4);
  }
  // Saddle: a long flattened oval, nose forward.
  lump.loft(blobRings(at(0, 0.935, 0.19), [0.062, 0.022, 0.15], 2, shade(PALETTE.bike, 1.1)), 8);
  return lump;
}

// ---------------------------------------------------------------- the rider

function torsoLump(kit: Kit): Lump {
  const lump = new Lump();
  const skin = PALETTE.skin;
  const trim = kit.helmet;
  const jersey = kit.jersey;
  // Jersey with a contrasting side panel: the sides of the ring (left and right) wear the trim.
  const jerseyBack = (a: number): number => (Math.sin(a) > 0.3 ? shade(jersey, 0.96) : jersey);
  const panel =
    (body: (a: number) => number) =>
    (a: number): number =>
      Math.abs(Math.cos(a)) > 0.78 ? shade(jersey, 0.62) : body(a);
  const plain = (a: number): number => (a >= 0 ? jersey : jersey);
  const ring = (y: number, rx: number, rz: number, color: Ring['color'], cz = 0): Ring => ({
    c: at(0, y, cz),
    u: at(rx, 0, 0),
    v: at(0, 0, rz),
    color,
  });
  const rings: Ring[] = [
    ring(-0.05, 0, 0, kit.shorts),
    ring(0.0, 0.165, 0.125, kit.shorts),
    ring(0.1, 0.175, 0.13, kit.shorts),
    ring(0.112, 0.174, 0.129, trim),
    ring(0.13, 0.17, 0.126, jersey),
    ring(0.27, 0.155, 0.115, panel(plain)),
    ring(0.42, 0.195, 0.13, panel(jerseyBack)),
    ring(0.54, 0.235, 0.135, panel(jerseyBack)),
    ring(0.62, 0.255, 0.115, jerseyBack),
    ring(0.7, 0, 0, jerseyBack),
  ];
  lump.loft(rings, 8);
  // Three pockets across the low back (local +z is the rider's back).
  for (const x of [-0.075, 0, 0.075]) {
    lump.loft(blobRings(at(x, 0.2, 0.108), [0.05, 0.055, 0.03], 2, shade(jersey, 0.8)), 4);
  }

  // Arms: shoulder to the hood by two-bone IK, built once in the seated pose.
  const toLocal = torsoMatrix().invert();
  const toLean = torsoMatrix();
  for (const side of [-1, 1]) {
    const shoulder = new Vector3(side * 0.225, 0.575, 0.0).applyMatrix4(toLean);
    const grip: Vec3 = [side * 0.2, 0.99, -0.575];
    const arm = solveArm([shoulder.x, shoulder.y, shoulder.z], grip, UPPER_ARM, FOREARM, [
      side * 0.45,
      -1,
      0.25,
    ]);
    const loc = (p: Vec3): V3 => {
      const v = new Vector3(...p).applyMatrix4(toLocal);
      return [v.x, v.y, v.z];
    };
    const s = loc([shoulder.x, shoulder.y, shoulder.z]);
    const e = loc(arm.elbow);
    const h = loc(arm.hand);
    const sleeve: Stop[] = [
      { t: 0, r: 0.068, color: jersey },
      { t: 0.5, r: 0.058, color: jersey },
      { t: 0.52, r: 0.054, color: skin },
      { t: 1, r: 0.048, color: skin },
    ];
    lump.loft(tubeRings(s, e, sleeve, { start: true, end: true }), 6);
    lump.loft(
      tubeRings(e, h, [
        { t: 0, r: 0.047, color: skin },
        { t: 1, r: 0.036, color: skin },
      ]),
      6,
    );
    // The hand: a rounded glove over the hood.
    lump.loft(blobRings([h[0], h[1], h[2]], [0.042, 0.046, 0.056], 2, GLOVE), 5);
  }

  // Neck and head in a frame that stays level with the road: built with its own rotation.
  const headPlace = new Matrix4().compose(
    new Vector3(0, 0.79, 0.05),
    new Quaternion().setFromEuler(new Euler(-TORSO_PITCH - 0.05, 0, 0)),
    new Vector3(1, 1, 1),
  );
  lump.loft(
    tubeRings(at(0, 0.6, 0), at(0, 0.8, 0.06), [
      { t: 0, r: 0.065, color: skin },
      { t: 1, r: 0.055, color: skin },
    ]),
    5,
  );
  const front = (a: number): number => {
    const dz = Math.sin(a); // -1 is the face (front), +1 the nape
    return dz < -0.55 ? 0 : 1;
  };
  const face =
    (band: boolean) =>
    (a: number): number => {
      if (front(a) === 0) return band ? GLASSES : skin;
      return Math.sin(a) > 0.5 ? HAIR : skin;
    };
  const headRings = [...blobRings(at(0, 0, 0), [0.098, 0.12, 0.118], 4, face(false))];
  // Eye band: the equator ring wears the sunglasses across the face.
  headRings[2]!.color = face(true);
  lump.loft(headRings, 8, headPlace);
  // Helmet shell: longer than the head, tipped up in front and tailing off at the back.
  const shell = blobRings(
    at(0, 0.025, 0.028),
    [0.116, 0.126, 0.168],
    3,
    (a) => {
      const vent = Math.abs(Math.cos(a * 2)) > 0.97 && Math.sin(a) < 0;
      return vent ? shade(kit.helmet, 0.55) : kit.helmet;
    },
    0,
    Math.PI * 0.56,
  );
  lump.loft(shell, 8, headPlace.clone().multiply(new Matrix4().makeRotationX(0.28)));
  return lump;
}

function torsoMatrix(): Matrix4 {
  return new Matrix4().compose(
    TORSO_POSITION,
    new Quaternion().setFromEuler(new Euler(TORSO_PITCH, 0, 0)),
    new Vector3(1, 1, 1),
  );
}

function thighLump(kit: Kit): Lump {
  const lump = new Lump();
  const stops: Stop[] = [
    { t: 0, r: 0.092, color: kit.shorts },
    { t: 0.55, r: 0.078, color: kit.shorts },
    { t: 0.58, r: 0.074, color: PALETTE.skin },
    { t: 1, r: 0.056, color: PALETTE.skin },
  ];
  lump.loft(tubeRings(at(0, 0, 0), at(0, -THIGH, 0), stops, { end: true }), 6);
  return lump;
}

function shinLump(): Lump {
  const lump = new Lump();
  const stops: Stop[] = [
    { t: 0, r: 0.056, color: PALETTE.skin },
    { t: 0.74, r: [0.052, 0.06], color: PALETTE.skin },
    { t: 0.77, r: 0.046, color: SOCK },
    { t: 1, r: 0.04, color: SOCK },
  ];
  lump.loft(tubeRings(at(0, 0, 0), at(0, -SHIN, 0), stops), 6);
  return lump;
}

/** A shoe in its own space: origin at the ankle, toe toward -z. */
function shoeLump(): Lump {
  const lump = new Lump();
  const ring = (z: number, y: number, rx: number, ry: number, color: number): Ring => ({
    c: at(0, y, z),
    u: at(rx, 0, 0),
    v: at(0, ry, 0),
    color,
  });
  lump.loft(
    [
      ring(0.07, -0.05, 0, 0, SHOE),
      ring(0.05, -0.052, 0.034, 0.042, SHOE),
      ring(-0.03, -0.075, 0.04, 0.034, SHOE),
      ring(-0.11, -0.088, 0.03, 0.022, shade(SHOE, 1.25)),
      ring(-0.15, -0.088, 0, 0, SHOE),
    ],
    5,
  );
  return lump;
}

function crankLump(): Lump {
  const lump = new Lump();
  // Local +y is the angle-0 direction; one arm per side, opposite each other.
  rod(lump, at(-0.075, 0, 0), at(-0.075, CRANK, 0), 0.014, PALETTE.post, 5);
  rod(lump, at(0.075, 0, 0), at(0.075, -CRANK, 0), 0.014, PALETTE.post, 5);
  const disc = (x: number): Ring[] => [
    { c: at(x, 0, 0), u: at(0, 0, 0), v: at(0, 0, 0), color: PALETTE.post },
    { c: at(x, 0, 0), u: at(0, 0.07, 0), v: at(0, 0, 0.07), color: PALETTE.post },
    {
      c: at(x + 0.012, 0, 0),
      u: at(0, 0.07, 0),
      v: at(0, 0, 0.07),
      color: shade(PALETTE.post, 0.8),
    },
    { c: at(x + 0.012, 0, 0), u: at(0, 0, 0), v: at(0, 0, 0), color: PALETTE.post },
  ];
  lump.loft(disc(0.062), 6);
  return lump;
}

function pedalLump(): Lump {
  const lump = new Lump();
  lump.loft(blobRings(at(0, 0, 0), [0.03, 0.012, 0.055], 2, PALETTE.bike), 4);
  return lump;
}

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
  const pedals: [Mesh, Mesh] = [
    new Mesh(pedalLump().build(), material()),
    new Mesh(pedalLump().build(), material()),
  ];
  lean.add(...pedals);

  // The rider.
  const torso = new Group();
  torso.position.copy(TORSO_POSITION);
  torso.rotation.x = TORSO_PITCH;
  mesh(torsoLump(kit), torso, 'body');
  lean.add(torso);

  const sides = [-1, 1] as const;
  const thighGeometry = thighLump(kit);
  const shinGeometry = shinLump();
  const shoeGeometry = shoeLump();
  const legMeshes: Mesh[] = [];
  const knees: Group[] = [];
  const ankles: Group[] = [];
  const hips: Group[] = [];
  const shared = thighGeometry.build();
  const sharedShin: BufferGeometry = shinGeometry.build();
  const sharedShoe: BufferGeometry = shoeGeometry.build();
  const legMaterial = material();
  for (const side of sides) {
    const hip = new Group();
    hip.position.set(side * HIP_X, HIP[0], HIP[1]);
    const thigh = new Mesh(shared, legMaterial);
    hip.add(thigh);
    lean.add(hip);
    const knee = new Group();
    knee.add(new Mesh(sharedShin, legMaterial));
    lean.add(knee);
    const ankle = new Group();
    ankle.add(new Mesh(sharedShoe, legMaterial));
    lean.add(ankle);
    legMeshes.push(thigh);
    hips.push(hip);
    knees.push(knee);
    ankles.push(ankle);
  }

  const place = (index: 0 | 1, angle: number): void => {
    const side = sides[index];
    const [py, pz] = pedalPoint(angle, BRACKET, CRANK);
    pedals[index].position.set(side * PEDAL_X, py, pz);
    const target: Point = [py + ANKLE_UP, pz + ANKLE_BACK];
    const leg = solveLeg(HIP, target, THIGH, SHIN);
    const hip = hips[index]!;
    const knee = knees[index]!;
    const ankle = ankles[index]!;
    // A bone hangs along -y; Rx(a) turns it to (0, -cos a, -sin a).
    hip.rotation.x = Math.atan2(-(leg.knee[1] - HIP[1]), -(leg.knee[0] - HIP[0]));
    knee.position.set(side * HIP_X, leg.knee[0], leg.knee[1]);
    knee.rotation.x = Math.atan2(-(leg.ankle[1] - leg.knee[1]), -(leg.ankle[0] - leg.knee[0]));
    ankle.position.set(side * HIP_X, leg.ankle[0], leg.ankle[1]);
    ankle.rotation.x = 0.12 * Math.sin(angle + index * Math.PI) - 0.05;
  };

  const pedal = (angle: number): void => {
    place(0, angle);
    place(1, angle + Math.PI);
    crank.rotation.x = -angle;
    wheels[0].rotation.x = -angle * WHEEL_PER_CRANK;
    wheels[1].rotation.x = -angle * WHEEL_PER_CRANK;
  };
  pedal(0);

  return {
    lean,
    torso,
    legs: [legMeshes[0]!, legMeshes[1]!],
    joints: {
      pedals,
      ankles: [ankles[0]!, ankles[1]!],
      knees: [knees[0]!, knees[1]!],
      wheels,
      crank,
    },
    pedal,
  };
}
