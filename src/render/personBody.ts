import {
  appearanceFor,
  appearanceFrame,
  type GlassesStyle,
  type FacialHair,
} from './riderAppearance';
import { SKIN_TONES, HAIR_COLORS } from './riderAppearance';
import { BufferGeometry, Float32BufferAttribute, Matrix3, Matrix4, Ray, Vector3 } from 'three';
import { ACTOR_SCALE } from './actors';
import { DEFAULT_STYLE } from './look';
import { bottleLump } from './props/feedKit';
import { PROP, SHIRTS } from './props/propPalette';
import { solveArm, type Vec3 } from './legIk';
import type { Lump } from './lump';
import {
  BODY,
  type Clothes,
  FAR_PARTS,
  forearmLump,
  type HandShape,
  headLump,
  NEAR_PARTS,
  type PartDetail,
  SHOE,
  shinLump,
  shoeLump,
  thighLump,
  torsoLump,
  upperArmLump,
} from './personParts';
import {
  bolder,
  headLump as riderHeadLump,
  helmetLump,
  glassesLump,
  quatFromDown,
  ROUND_SCALE,
  rigFor,
  type Kit,
} from './riderRound';

/*
 * The roadside person: a standing body in the riders' cast (their scale, their dial, their light), built
 * from its own parts (personParts.ts) and assembled upright by placing each part at its joints: the legs
 * and arms solved to where the pose puts the feet and the hands. Dressed in street clothes by color.
 *
 * Each arm (its sleeve, forearm, hand and anything in the hand) is a run of vertices of its own, joined to
 * nothing else: the reactions turn it whole about its shoulder (props/motionKit.ts).
 */

export const PERSON_POSES = [
  'standing',
  'clapping',
  'cheering',
  'cheeringBoth',
  'leaning',
  'offering',
] as const;
export type PersonPose = (typeof PERSON_POSES)[number];

const RIG = rigFor(DEFAULT_STYLE);

/** A person's clothes, skin and hair, by the shirt index (so a crowd varies). */
export interface Look {
  skin: number;
  jersey: number;
  trousers: number;
  /** Long trousers to the shoe; false keeps shorts and bare shins. */
  long: boolean;
  hair: number;
  /** Hair to the jaw at the back and sides rather than short. */
  longHair?: boolean;
  cap?: number;
  shoe: number;
  face?: number;
  sunglasses?: boolean;
  glasses?: GlassesStyle;
  facialHair?: FacialHair;
  frame?: number;
  lens?: number;
  hoodie?: boolean;
  vest?: boolean;
  polo?: boolean;
  /** Across and up, around the rider's figure. */
  build: number;
  height: number;
}

/** Where a hand goes: from the shoulder (`rel`) or in the figure's own space (`abs`), elbow toward `hint`. */
export interface ArmSpec {
  readonly rel?: Vec3;
  readonly abs?: Vec3;
  readonly hint: Vec3;
  /** 1 reaches the whole way; less leaves the elbow softly bent. */
  readonly slack?: number;
  /** Open (the default) or a fist. */
  readonly hand?: HandShape;
  /** Which way the palm faces (figure space); the default is in toward the body's middle. */
  readonly palm?: Vec3;
}

export interface FigureSpec {
  /** The torso's pitch about x: negative leans forward. */
  readonly pitch: number;
  /** How far the hips drop (knees bend), figure meters. */
  readonly drop: number;
  /** Each foot: across, along (negative is forward), the toe's turn out (radians). */
  readonly feet: readonly [
    { x: number; z: number; turn: number; bend?: number },
    { x: number; z: number; turn: number; bend?: number },
  ];
  /** Left (x < 0) and right arm. */
  readonly arms: readonly [ArmSpec, ArmSpec];
  /** A bottle in this hand (0 left, 1 right). */
  readonly bottle?: { hand: 0 | 1; color: number };
  /** Smiling wide: a cheering or clapping person. */
  readonly smile?: boolean;
  /** The head's own pitch (radians): nodding to the hands, or straight. */
  readonly head?: number;
}

const DOWN_LEFT: ArmSpec = { rel: [-0.02, -0.52, -0.04], hint: [-0.4, -0.2, 0.9], slack: 0.97 };

export const POSES: Record<PersonPose, FigureSpec> = {
  // Weight on the left leg, the right foot forward and turned out a little, the arms loose with a soft elbow.
  standing: {
    pitch: 0.03,
    drop: 0.02,
    feet: [
      { x: -0.12, z: 0, turn: 0.12 },
      { x: 0.13, z: -0.07, turn: -0.22, bend: 0.12 },
    ],
    arms: [DOWN_LEFT, { rel: [0.03, -0.49, -0.12], hint: [0.4, -0.2, 0.9], slack: 0.94 }],
  },
  // The forearms up in front of the chest, the hands together, palm to palm.
  clapping: {
    smile: true,
    pitch: 0.03,
    drop: 0.015,
    feet: [
      { x: -0.12, z: 0.01, turn: 0.15 },
      { x: 0.13, z: -0.04, turn: -0.2, bend: 0.08 },
    ],
    arms: [
      { rel: [0.142, -0.12, -0.4], hint: [-1, -0.7, 0], slack: 0.92 },
      { rel: [-0.142, -0.12, -0.4], hint: [1, -0.7, 0], slack: 0.92 },
    ],
  },
  // One arm up with a bent elbow and a fist; the other at the side.
  cheering: {
    smile: true,
    pitch: 0.06,
    drop: 0.02,
    feet: [
      { x: -0.12, z: -0.02, turn: 0.2 },
      { x: 0.14, z: 0.03, turn: -0.22, bend: 0.1 },
    ],
    arms: [DOWN_LEFT, { rel: [0.12, 0.5, -0.12], hint: [1, 0.2, 0.7], slack: 0.93, hand: 'fist' }],
  },
  // Both arms up, elbows out, fists above the head.
  cheeringBoth: {
    smile: true,
    pitch: 0.06,
    drop: 0.015,
    feet: [
      { x: -0.14, z: 0, turn: 0.2 },
      { x: 0.14, z: -0.02, turn: -0.2 },
    ],
    arms: [
      { rel: [-0.15, 0.5, -0.1], hint: [-1, 0.2, 0.7], slack: 0.93, hand: 'fist' },
      { rel: [0.18, 0.46, -0.06], hint: [1, 0.2, 0.7], slack: 0.9, hand: 'fist' },
    ],
  },
  // Tipped forward over the barrier, the forearms resting on its top, palms down (set from its height at build).
  leaning: {
    pitch: -0.72,
    drop: 0.005,
    feet: [
      { x: -0.12, z: 0.05, turn: 0.15 },
      { x: 0.13, z: -0.08, turn: -0.15 },
    ],
    arms: [
      { abs: [-0.15, 0, -0.42], hint: [-1, 0, 0], slack: 1, palm: [0, -1, 0] },
      { abs: [0.18, 0, -0.42], hint: [1, 0, 0], slack: 1, palm: [0, -1, 0] },
    ],
  },
  // The road-side (right) arm out ahead and a little down, a bottle in the fist; the left at the side.
  offering: {
    pitch: 0.0,
    drop: 0.02,
    feet: [
      { x: -0.12, z: 0.02, turn: 0.2 },
      { x: 0.13, z: -0.1, turn: -0.15, bend: 0.1 },
    ],
    arms: [
      DOWN_LEFT,
      { rel: [0.04, -0.2, -0.5], hint: [0.5, -0.8, 0.3], slack: 0.95, hand: 'fist' },
    ],
    bottle: { hand: 1, color: 0 },
  },
};

/**
 * A person's build: how much wider and deeper the trunk is, how much thicker the limbs, how much broader
 * the shoulders than the waist, and the legs' length against the rider's (the trunk gives back what the
 * legs take). The person's height is not here: it is the scale he is placed at (`HEIGHTS`), free.
 */
export interface Physique {
  readonly name: string;
  readonly across: number;
  readonly deep: number;
  readonly limbs: number;
  readonly shoulders: number;
  readonly legs: number;
}

export const AVERAGE: Physique = {
  name: 'average',
  across: 1,
  deep: 1,
  limbs: 1,
  shoulders: 1,
  legs: 1,
};
/** The four builds: slim, average, stocky, broad-shouldered. */
export const BUILDS: readonly Physique[] = [
  { name: 'slim', across: 0.9, deep: 0.88, limbs: 0.86, shoulders: 1, legs: 1 },
  AVERAGE,
  { name: 'stocky', across: 1.1, deep: 1.2, limbs: 1.14, shoulders: 1.02, legs: 1 },
  { name: 'broad', across: 1.02, deep: 1.04, limbs: 1.08, shoulders: 1.13, legs: 1 },
];
/** Leg length against the rider's: a little shorter, the same, a little longer. */
export const LEGS = [0.95, 1, 1.05] as const;
/** Heights a person is drawn at, against today's: 0.90 to 1.08 in seven steps. */
export const HEIGHTS = [0.9, 0.93, 0.96, 0.99, 1.02, 1.05, 1.08] as const;

/** A placed person's body, from a seed (his place): a build, a leg length and a height, stable. */
export function physiqueOf(seed: number): { physique: Physique; height: number } {
  let h = Math.imul(seed | 0, 0x9e3779b1) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b) >>> 0;
  h = (h ^ (h >>> 13)) >>> 0;
  const build = BUILDS[h % BUILDS.length]!;
  const legs = LEGS[(h >>> 4) % LEGS.length]!;
  const height = HEIGHTS[(h >>> 8) % HEIGHTS.length]!;
  return {
    physique: legs === 1 ? build : { ...build, name: `${build.name}-${legs}`, legs },
    height,
  };
}

/** The ankle's height over the sole, figure meters. */
export const ANKLE_HEIGHT = SHOE.ankle;

/** The straight leg is nearly straight; the other has a slight bend at the knee. */
const STRAIGHT = 0.997;
const BENT = 0.972;

const cache = new Map<string, BufferGeometry>();
const part = (key: string, make: () => Lump): BufferGeometry => {
  let g = cache.get(key);
  if (!g) {
    g = make().build();
    cache.set(key, g);
  }
  return g;
};

class Merge {
  readonly pos: number[] = [];
  readonly nor: number[] = [];
  readonly col: number[] = [];
  readonly idx: number[] = [];
  get count(): number {
    return this.pos.length / 3;
  }
  add(g: BufferGeometry, m: Matrix4): void {
    // Straight into the arrays: no clone of the part per placement.
    const base = this.count;
    const normal = new Matrix3().getNormalMatrix(m);
    const v = new Vector3();
    const [p, n, c] = [
      g.getAttribute('position'),
      g.getAttribute('normal'),
      g.getAttribute('color'),
    ];
    for (let i = 0; i < p.count; i++) {
      v.set(p.getX(i), p.getY(i), p.getZ(i)).applyMatrix4(m);
      this.pos.push(v.x, v.y, v.z);
      v.set(n.getX(i), n.getY(i), n.getZ(i)).applyMatrix3(normal).normalize();
      this.nor.push(v.x, v.y, v.z);
      this.col.push(c.getX(i), c.getY(i), c.getZ(i));
    }
    const index = g.getIndex()!;
    for (let i = 0; i < index.count; i++) this.idx.push(base + index.getX(i));
  }
  build(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx);
    return g;
  }
}

const at = (v: Vector3 | readonly number[]): Matrix4 => {
  const p = v instanceof Vector3 ? v : new Vector3(v[0], v[1], v[2]);
  return new Matrix4().makeTranslation(p.x, p.y, p.z);
};
const down = (from: Vector3, to: Vector3): Matrix4 =>
  new Matrix4().compose(from, quatFromDown(to.clone().sub(from)), new Vector3(1, 1, 1));

/**
 * A limb's frame from `from` to `to` (its -y runs along the limb), turned about the limb so that its +x
 * faces `palm` as nearly as it can.
 */
function limbFrame(from: Vector3, to: Vector3, palm: Vector3): Matrix4 {
  const y = from.clone().sub(to).normalize();
  let x = palm.clone().addScaledVector(y, -palm.dot(y));
  if (x.lengthSq() < 1e-6) x = new Vector3(0, 0, -1).addScaledVector(y, y.z);
  x.normalize();
  const z = x.clone().cross(y);
  return new Matrix4().makeBasis(x, y, z).setPosition(from);
}

/** Lowest triangle hit under a vertical contact line, in the supplied placement frame. */
function surfaceBottom(
  g: BufferGeometry,
  matrix: Matrix4,
  x: number,
  z: number,
  transformed?: Vector3[],
): number {
  const p = g.getAttribute('position');
  const index = g.index!;
  const vertices =
    transformed ??
    Array.from({ length: p.count }, (_, k) =>
      new Vector3().fromBufferAttribute(p, k).applyMatrix4(matrix),
    );
  const ray = new Ray(new Vector3(x, 10, z), new Vector3(0, -1, 0));
  let bottom = Infinity;
  for (let k = 0; k < index.count; k += 3) {
    const hit = ray.intersectTriangle(
      vertices[index.getX(k)]!,
      vertices[index.getX(k + 1)]!,
      vertices[index.getX(k + 2)]!,
      false,
      new Vector3(),
    );
    if (hit) bottom = Math.min(bottom, hit.y);
  }
  return bottom;
}

export interface FigureExtras {
  /** The helmet and glasses of a rider who got off (a rider's head kit). */
  readonly helmet?: number;
  /** Another head in place of the person's (its lump in the head's frame, scale and lift, see friendHead.ts). */
  readonly head?: { lump: Lump; scale: number; lift: number };
  /** Hand targets in the figure's space, overriding the pose's arms. */
  readonly hands?: readonly [Vec3, Vec3];
  /** How far the head's pivot rises above a person's (for a bigger head on a longer neck), figure meters. */
  readonly headRaise?: number;
  /** How far the shoulders rise (a shrug), figure meters. */
  readonly shrug?: number;
  /** A hand shape for both hands, overriding the pose's; and which way the palms face. */
  readonly grip?: { readonly hand: HandShape; readonly palm: Vec3 };
}

/** The pose's joints, for tests and for placing things in the hands; and where each arm's vertices are. */
export interface FigureJoints {
  readonly hands: readonly [Vector3, Vector3];
  readonly elbows: readonly [Vector3, Vector3];
  readonly feet: readonly [Vector3, Vector3];
  /** Each foot's turn out (radians, as placed). */
  readonly feetTurn: readonly [number, number];
  readonly knees: readonly [Vector3, Vector3];
  readonly head: Vector3;
  readonly shoulders: readonly [Vector3, Vector3];
  /** Each arm's vertices: the first and one past the last (sleeve, forearm, hand, what it holds). */
  readonly arms: readonly [readonly [number, number], readonly [number, number]];
  /** The top of the neck, where a head sits (figure space). */
  readonly neckTop: Vector3;
  /** Surface ranges for contact and collision inspection (no extra draw parts). */
  readonly surfaces: { torso: readonly [number, number]; head: readonly [number, number] };
}

/**
 * The figure, facing -z at the rider's own scale (feet at y = 0), as one geometry; `joints` says
 * where the hands and feet are. `barrierTop` is where the leaning forearms rest (figure meters).
 */
export function buildFigure(
  spec: FigureSpec,
  look: Look,
  options: {
    cycling?: boolean;
    barrierTop?: number;
    /** Cushion top above the footplate; solves the existing pelvis surface onto it. */
    seatHeight?: number;
    extras?: FigureExtras;
    bottle?: number;
    far?: boolean;
    /** The body's build and leg length (`AVERAGE` by default). */
    physique?: Physique;
    /** Hand spots given in the figure's space (`abs`, the barrier's top) are divided by this: a person drawn
     * this much taller still puts his hands on them. */
    height?: number;
  } = {},
): { geometry: BufferGeometry; joints: FigureJoints } {
  const P = options.physique ?? AVERAGE;
  const tall = options.height ?? 1;
  const thighLen = RIG.thigh * P.legs;
  const shinLen = RIG.shin * P.legs;
  const LEG = thighLen + shinLen;
  // A longer leg goes with a shorter trunk, so a build changes the proportions more than the height.
  const trunk = P.legs ** -0.6;
  const D: PartDetail = options.far ? FAR_PARTS : NEAR_PARTS;
  const clothes: Clothes = {
    cycling: options.cycling ?? false,
    skin: look.skin,
    hoodie: look.hoodie ?? false,
    vest: look.vest ?? false,
    polo: look.polo ?? false,
    shirt: bolder(look.jersey, RIG.style),
    trousers: bolder(look.trousers, RIG.style),
  };
  const key = (name: string, extra = ''): string =>
    `${options.far ? 'far' : 'near'}|${options.cycling ?? false}|${P.name}|${name}|${look.skin}|${look.jersey}|${look.trousers}|${look.long}|${look.hair}|${look.longHair ?? false}|${look.cap ?? 0}|${look.shoe}|${look.face}|${look.sunglasses}|${look.glasses}|${look.facialHair}|${look.frame}|${look.lens}|${look.hoodie}|${look.vest}|${look.polo}|${extra}`;
  const m = new Merge();

  // The legs: the weight on the straight one, its ankle on its spot and the hip over it; the other
  // foot comes in as far as its knee needs to bend a little.
  const hipX = (i: number): number => (i === 0 ? -1 : 1) * RIG.hipX;
  const dropHip = (i: number, factor: number): number =>
    ANKLE_HEIGHT +
    Math.sqrt(
      Math.max(
        0.01,
        (LEG * factor) ** 2 - Math.hypot(spec.feet[i]!.x - hipX(i), spec.feet[i]!.z) ** 2,
      ),
    );
  const bentOne = spec.feet.findIndex((f) => f.bend !== undefined);
  const support = bentOne === 0 ? 1 : 0;
  let hipY =
    (bentOne < 0
      ? Math.min(dropHip(0, STRAIGHT), dropHip(1, STRAIGHT))
      : dropHip(support, STRAIGHT)) - spec.drop;
  if (options.seatHeight !== undefined) {
    const frame = new Matrix4()
      .makeTranslation(0, hipY, 0)
      .multiply(new Matrix4().makeRotationX(spec.pitch))
      .multiply(new Matrix4().makeScale(P.across, trunk, P.deep));
    const pelvis = part(key('torso'), () => torsoLump(clothes, D, P.shoulders)).getAttribute(
      'position',
    );
    let bottom = Infinity;
    for (let i = 0; i < pelvis.count; i++) {
      bottom = Math.min(bottom, new Vector3().fromBufferAttribute(pelvis, i).applyMatrix4(frame).y);
    }
    hipY += options.seatHeight - bottom;
  }
  const feet = spec.feet.map((f, i) => {
    let z = f.z;
    if (i === bentOne) {
      const dy = hipY - ANKLE_HEIGHT;
      const run = Math.sqrt(Math.max(0, (LEG * BENT) ** 2 - dy * dy));
      const dx = f.x - hipX(i);
      const room = Math.sqrt(Math.max(0, run * run - dx * dx));
      z = Math.max(-room, Math.min(room, z));
    }
    return new Vector3(f.x, ANKLE_HEIGHT, z);
  });
  const hips = [0, 1].map((i) => new Vector3(hipX(i), hipY, 0));
  const kneeAt: Vector3[] = [];
  // Limbs thicken with the build (in their own frames, across the limb only).
  const girth = new Matrix4().makeScale(P.limbs, 1, P.limbs);
  const sole = look.shoe === PROP_WHITE_SHOE ? 0x9a958c : 0xd8d2c4;
  [0, 1].forEach((i) => {
    const hip = hips[i]!;
    const ankle = feet[i]!;
    const s = i === 0 ? -1 : 1;
    const leg = solveArm([hip.x, hip.y, hip.z], [ankle.x, ankle.y, ankle.z], thighLen, shinLen, [
      s * 0.12,
      0,
      -1,
    ]);
    const knee = new Vector3(...leg.elbow);
    kneeAt.push(knee);
    const ankleAt = new Vector3(...leg.hand);
    m.add(
      part(key('thigh'), () => thighLump(clothes, look.long, thighLen, D)),
      down(hip, knee).multiply(girth),
    );
    m.add(
      part(key('shin'), () => shinLump(clothes, look.long, SOCK, shinLen, D)),
      down(knee, ankleAt).multiply(girth),
    );
    m.add(
      part(key('shoe'), () => shoeLump(look.shoe, sole, D, options.cycling)),
      at(ankleAt).multiply(new Matrix4().makeRotationY(spec.feet[i]!.turn)),
    );
  });

  // The torso stands on the pelvis between the hips, tipped by the pose.
  // `torso` places it; `body` also scales it to the build (wider, deeper, its length against the legs').
  const torso = new Matrix4()
    .makeTranslation(0, hipY, 0)
    .multiply(new Matrix4().makeRotationX(spec.pitch));
  const body = torso.clone().multiply(new Matrix4().makeScale(P.across, trunk, P.deep));
  const torsoStart = m.count;
  m.add(
    part(key('torso'), () => torsoLump(clothes, D, P.shoulders)),
    body,
  );

  const torsoEnd = m.count;
  // The head on its pivot, level against the torso's pitch.
  const other = options.extras?.head;
  const helmet = options.extras?.helmet;
  // The head sits where the scaled neck ends, at its own size.
  const neckEnd = new Vector3(0, BODY.headY + (options.extras?.headRaise ?? 0), BODY.headZ)
    .applyMatrix4(body)
    .applyMatrix4(torso.clone().invert());
  const pivot = new Matrix4()
    .makeTranslation(neckEnd.x, neckEnd.y, neckEnd.z)
    .multiply(new Matrix4().makeRotationX(-spec.pitch * 0.7 + (spec.head ?? 0)));
  const headMatrix = torso.clone().multiply(pivot);
  if (other) {
    m.add(
      // Not cached: each other head is its own lump (the figure that wears it is built once).
      other.lump.build(),
      headMatrix
        .clone()
        .multiply(at([0, other.lift, 0]))
        .multiply(new Matrix4().makeScale(other.scale, other.scale, other.scale)),
    );
  } else if (helmet !== undefined) {
    // A rider who got off: the rider's own head, glasses and helmet, at the rider's scale.
    const kit: Kit = { jersey: clothes.shirt, shorts: clothes.trousers, helmet };
    const scaled = headMatrix
      .clone()
      .multiply(new Matrix4().makeScale(RIG.head, RIG.head, RIG.head));
    m.add(
      part(key('riderhead', `${helmet}`), () =>
        riderHeadLump(
          kit,
          { ...RIG, skin: look.skin },
          options.far ? { sides: 9, step: 2, plain: true } : { sides: 10 },
        ),
      ),
      scaled,
    );
    m.add(
      part(key('helmet', `${helmet}`), () =>
        helmetLump(kit, 6, 4, true).add(glassesLump(kit, true)),
      ),
      scaled,
    );
  } else {
    const hair = {
      color: look.hair,
      face: look.face ?? 0,
      sunglasses: look.sunglasses ?? false,
      ...(look.glasses
        ? {
            glasses: look.glasses,
            facialHair: look.facialHair ?? 'none',
            frame: look.frame ?? 0x222222,
            lens: look.lens ?? 0,
          }
        : {}),
      ...(look.cap === undefined ? {} : { cap: look.cap }),
      ...(look.longHair ? { long: true } : {}),
    };
    m.add(
      part(key('head', spec.smile ? 'smile' : 'calm'), () =>
        headLump(look.skin, hair, spec.smile ? 'smile' : 'calm', D),
      ),
      headMatrix
        .clone()
        .multiply(
          new Matrix4().makeScale(
            BODY.head * [1, 0.92, 1.08][look.face ?? 0]!,
            BODY.head * [1, 1.04, 0.96][look.face ?? 0]!,
            BODY.head,
          ),
        ),
    );
  }

  const headEnd = m.count;
  // The arms: each hand to its spot, the elbow bent the way the pose says, the palm turned as it says.
  const shoulders = [-1, 1].map((s) =>
    new Vector3(s * BODY.shoulderX * P.shoulders, BODY.shoulderY, BODY.shoulderZ).applyMatrix4(
      body,
    ),
  );
  const hands: Vector3[] = [];
  const elbows: Vector3[] = [];
  const arms: [number, number][] = [];
  [0, 1].forEach((i) => {
    const arm = spec.arms[i]!;
    const side = i === 0 ? -1 : 1;
    const from = shoulders[i]!;
    let target: Vec3;
    if (options.extras?.hands) target = options.extras.hands[i]!;
    else if (arm.abs)
      target = [
        arm.abs[0] / tall,
        (arm.abs[1] || (options.barrierTop ?? 0.7)) / tall,
        arm.abs[2] / tall,
      ];
    else target = [from.x + arm.rel![0], from.y + arm.rel![1], from.z + arm.rel![2]];
    const to = new Vector3(...target);
    const reach = (BODY.upperArm + BODY.forearm) * (arm.slack ?? 1);
    const d = to.clone().sub(from);
    if (d.length() > reach) to.copy(from).addScaledVector(d.normalize(), reach);
    const grip = options.extras?.grip;
    const palm = new Vector3(...(grip?.palm ?? arm.palm ?? [-side, 0, 0]));
    const shape: HandShape = grip?.hand ?? arm.hand ?? (spec === POSES.clapping ? 'clap' : 'open');
    const thumb = side as 1 | -1;
    let forePart = part(key('fore', `${shape}|${thumb}`), () =>
      forearmLump(look.skin, shape, thumb, D, undefined, look.hoodie ? clothes.shirt : undefined),
    );
    const solve = () => {
      const sol = solveArm(
        from.toArray() as Vec3,
        to.toArray() as Vec3,
        BODY.upperArm,
        BODY.forearm,
        arm.hint,
      );
      const elbow = new Vector3(...sol.elbow);
      const hand = new Vector3(...sol.hand);
      if (spec === POSES.leaning) {
        // Rest the entire forearm along the rail. Solve the upper arm to that support
        // plane; the wrist cannot pull the elbow below it as unconstrained IK did.
        const z = arm.abs![2] / tall;
        const dx = Math.sqrt(
          Math.max(0.001, BODY.upperArm ** 2 - (from.y - to.y) ** 2 - (from.z - z) ** 2),
        );
        elbow.set(from.x + side * dx, to.y, z);
        hand.set(elbow.x - side * BODY.forearm, to.y, z);
      }
      const frame = limbFrame(elbow, hand, palm);
      if (spec === POSES.clapping) {
        // Articulate at the wrist: broad palms oppose for claps, face the rail for leaning.
        const fingers = spec === POSES.clapping ? new Vector3(0, 1, 0) : new Vector3(0, 0, -1);
        const y = fingers.negate();
        const x = palm.clone().normalize();
        const desired = new Matrix4().makeBasis(x, y, x.clone().cross(y));
        const turn = new Matrix4().extractRotation(frame).invert().multiply(desired);
        forePart = forearmLump(
          look.skin,
          shape,
          thumb,
          D,
          turn,
          look.hoodie ? clothes.shirt : undefined,
        ).build();
        hand
          .set(0, BODY.wrist - BODY.forearm, 0)
          .applyMatrix4(turn)
          .add(new Vector3(0, -BODY.wrist, 0))
          .applyMatrix4(frame);
      }
      return { elbow, hand, frame };
    };
    let solved = solve();
    // Fit the existing hand surface, not its center, to its support. This runs once per cached
    // figure; the topology, limb lengths and chunky hand proportions stay unchanged.
    if (spec === POSES.clapping || spec === POSES.leaning) {
      for (let iteration = 0; iteration < 20; iteration++) {
        const p = forePart.getAttribute('position');
        const frame = solved.frame.clone().multiply(girth);
        const vertices = Array.from({ length: p.count }, (_, k) =>
          new Vector3().fromBufferAttribute(p, k).applyMatrix4(frame),
        );
        let error: number;
        if (spec === POSES.clapping) {
          const inner = vertices
            .filter((_, k) => p.getY(k) < -BODY.wrist - 0.001)
            .map((v) => v.x * side);
          error = Math.min(...inner);
          to.x -= side * error;
        } else {
          // Support across the rail's faceted crown, not just under the hand's center:
          // a sloping palm must not cut through the far edge after its center touches.
          const r = options.far ? 0.045 : 0.034;
          error = Infinity;
          for (const dx of [-0.025, 0, 0.025])
            for (let k = -7; k <= 7; k++) {
              const dz = (k * r) / 8;
              const rise = options.far
                ? r - Math.abs(dz)
                : Math.min(r / 2, r - Math.abs(dz)) * Math.sqrt(3);
              const bottom = surfaceBottom(
                forePart,
                frame,
                solved.hand.x + dx / tall,
                (arm.abs![2] + dz) / tall,
                vertices,
              );
              error = Math.min(error, bottom - ((options.barrierTop ?? 0.7) + rise) / tall);
            }
          if (!Number.isFinite(error)) break;
          to.y -= error;
        }
        solved = solve();
        if (Math.abs(error) < 1e-7) break;
      }
    }
    const { elbow, hand, frame: foreFrame } = solved;
    const start = m.count;
    m.add(
      part(key('upper'), () => upperArmLump(clothes, D)),
      limbFrame(from, elbow, palm).multiply(girth),
    );
    m.add(forePart, foreFrame.clone().multiply(girth));
    if (spec.bottle?.hand === i) {
      // A bottle (the feed zone's own, a quarter larger to suit the hand) through the fist, along its width.
      const colors = [0xe8e4d6, 0x2f8fd8, 0xe0a812];
      const color = colors[(options.bottle ?? spec.bottle.color) % colors.length]!;
      const k = 1.25;
      const grip = new Matrix4()
        .makeTranslation(0.004, -BODY.forearm, 0)
        .multiply(new Matrix4().makeRotationX(Math.PI / 2))
        .multiply(new Matrix4().makeScale(k, k, k))
        .multiply(at([0, -0.075, 0]));
      m.add(
        part(`bottle|${options.far ? 'far' : 'near'}|${color}`, () =>
          bottleLump(color, !options.far),
        ),
        foreFrame.clone().multiply(grip),
      );
    }
    arms.push([start, m.count]);
    hands.push(hand);
    elbows.push(elbow);
  });

  // The build and the height of this person around the rider's figure.
  const geometry = m.build();
  const scale = new Matrix4().makeScale(look.build, look.height, look.build);
  geometry.applyMatrix4(scale);
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  const sc = (v: Vector3): Vector3 => v.clone().applyMatrix4(scale);
  return {
    geometry,
    joints: {
      hands: [sc(hands[0]!), sc(hands[1]!)],
      elbows: [sc(elbows[0]!), sc(elbows[1]!)],
      feet: [sc(feet[0]!), sc(feet[1]!)],
      feetTurn: [spec.feet[0].turn, spec.feet[1].turn],
      knees: [sc(kneeAt[0]!), sc(kneeAt[1]!)],
      head: sc(new Vector3().setFromMatrixPosition(headMatrix)),
      shoulders: [sc(shoulders[0]!), sc(shoulders[1]!)],
      arms: [arms[0]!, arms[1]!],
      surfaces: { torso: [torsoStart, torsoEnd], head: [torsoEnd, headEnd] },
      neckTop: sc(new Vector3(0, BODY.headY - 0.04, BODY.headZ).applyMatrix4(body)),
    },
  };
}

/** The riders' own scale in the world: actor, round and the figure's grow. */
export const PERSON_SCALE = ACTOR_SCALE * ROUND_SCALE * RIG.grow;

const SOCK = 0xf4f2ea;
const PROP_WHITE_SHOE = 0xfbfbf8;

/** A person's look from the shirt index: six shirts, eight skins, six hair colors, a cap on one in three. */
export function lookOf(shirt: number, variant = 0): Look {
  const k = ((shirt % SHIRTS.length) + SHIRTS.length) % SHIRTS.length;
  const appearance = appearanceFor(`fan-${shirt + variant * SHIRTS.length}`);
  const look: Look = {
    glasses: shirt % 3 === 1 ? appearance.glasses : 'none',
    facialHair: appearance.facialHair,
    frame: appearanceFrame(appearance, SHIRTS[k]!),
    lens: appearance.lens,
    skin: SKIN_TONES[(((shirt * 3) % SKIN_TONES.length) + SKIN_TONES.length) % SKIN_TONES.length]!,
    jersey: SHIRTS[k] as number,
    trousers: k % 2 === 0 ? PROP.jeans : PROP.shorts,
    long: k % 2 === 0,
    hair: HAIR_COLORS[k % HAIR_COLORS.length]!,
    ...(k % 3 === 2 ? { longHair: true } : {}),
    shoe: [0x3a3d42, PROP_WHITE_SHOE, 0x855737, 0xb34738][k % 4]!,
    face: k % 3,
    sunglasses: k % 3 === 1,
    hoodie: k === 2,
    // The body's build and height come from where he stands (`physiqueOf`), not from the shirt.
    build: 1,
    height: 1,
  };
  return k % 3 === 1 ? { ...look, cap: SHIRTS[(k + 3) % SHIRTS.length] as number } : look;
}

const figures = new Map<string, ReturnType<typeof buildFigure>>();

/**
 * The person for a pose and a shirt, at the rider's scale, feet at y = 0, facing -z. Built once. `height`
 * is the scale he will be placed at: it only matters where his hands go to fixed spots (a barrier).
 */
export function personFigure(
  pose: PersonPose,
  shirt: number,
  bottle = 0,
  barrierTop = 0.7,
  far = false,
  physique: Physique = AVERAGE,
  height = 1,
) {
  const key = `${pose}|${shirt}|${bottle}|${barrierTop}|${far}|${physique.name}|${height}`;
  let f = figures.get(key);
  if (!f) {
    f = buildFigure(POSES[pose], lookOf(shirt, PERSON_POSES.indexOf(pose)), {
      barrierTop,
      bottle,
      far,
      physique,
      height,
    });
    figures.set(key, f);
  }
  return f;
}
