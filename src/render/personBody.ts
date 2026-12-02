import { BufferGeometry, Float32BufferAttribute, Matrix4, Vector3 } from 'three';
import { ACTOR_SCALE } from './actors';
import { DEFAULT_STYLE } from './look';
import { PROP, SHIRTS } from './props/propPalette';
import { solveArm, type Vec3 } from './legIk';
import { Lump, tubeRings } from './lump';
import {
  bodyLump,
  bolder,
  forearmLump,
  HEAD_Z,
  headLump,
  helmetLump,
  quatFromDown,
  ROUND_SCALE,
  rigFor,
  SHOULDER,
  shoeLump,
  shinLump,
  thighLump,
  upperArmLump,
  type Detail,
  type HeadHair,
  type Kit,
  FOREARM,
  UPPER_ARM,
} from './riderRound';

/*
 * The roadside person is the rider's own body standing up: the same torso, head, arms, legs and
 * shoes the riders are built from (riderRound.ts), at the same dial, thinned for the distance and
 * assembled upright by rotating the parts at their joints. Dressed in street clothes by color.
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

/** How much of each part a person has: the head and the torso keep their sides; limbs are lighter. */
export const PERSON_DETAIL = {
  head: { sides: 10, hairStep: 3 } as Detail,
  body: { sides: 9, step: 4, band: false } as Detail,
  arm: { sides: 6, step: 2 } as Detail,
  leg: { sides: 6, step: 2 } as Detail,
  shoe: { sides: 8, step: 2 } as Detail,
};

/** The person seen from far off (past the crowd's far distance): the same shape, a fraction of the sides. */
export const PERSON_DETAIL_FAR = {
  head: { sides: 8, step: 3, plain: true, coarse: true } as Detail,
  body: { sides: 6, step: 5, band: false, coarse: true } as Detail,
  arm: { sides: 4, step: 3, coarse: true } as Detail,
  leg: { sides: 4, step: 3, coarse: true } as Detail,
  shoe: { sides: 5, step: 3 } as Detail,
};

const RIG = rigFor(DEFAULT_STYLE);

/** A person's clothes, skin and hair, by the shirt index (so a crowd varies). */
export interface Look {
  skin: number;
  jersey: number;
  trousers: number;
  /** Long trousers to the shoe; false keeps shorts and bare shins. */
  long: boolean;
  hair: number;
  cap?: number;
  shoe: number;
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
  /** Smiling: a cheering or clapping person. */
  readonly smile?: boolean;
  /** The head's own pitch (radians): nodding to the hands, or straight. */
  readonly head?: number;
}

export const POSES: Record<PersonPose, FigureSpec> = {
  // Weight on the left leg, the right foot forward and turned out, the arms loose with a soft elbow.
  standing: {
    pitch: 0.05,
    drop: 0.02,
    feet: [
      { x: -0.125, z: 0, turn: 0.15 },
      { x: 0.135, z: -0.07, turn: -0.4, bend: 0.12 },
    ],
    arms: [
      { rel: [-0.02, -0.5, -0.05], hint: [-0.4, -0.2, 0.9], slack: 0.97 },
      { rel: [0.03, -0.46, -0.14], hint: [0.4, -0.2, 0.9], slack: 0.93 },
    ],
  },
  // The forearms up in front of the chest, the hands together.
  clapping: {
    smile: true,
    pitch: 0.03,
    drop: 0.015,
    feet: [
      { x: -0.12, z: 0.01, turn: 0.2 },
      { x: 0.13, z: -0.04, turn: -0.3, bend: 0.08 },
    ],
    arms: [
      { rel: [0.235, -0.1, -0.4], hint: [-1, -0.7, 0], slack: 0.92 },
      { rel: [-0.235, -0.1, -0.4], hint: [1, -0.7, 0], slack: 0.92 },
    ],
  },
  // One arm up with a bent elbow and a fist; the other at the side.
  cheering: {
    smile: true,
    pitch: 0.1,
    drop: 0.02,
    feet: [
      { x: -0.12, z: -0.02, turn: 0.3 },
      { x: 0.14, z: 0.03, turn: -0.35, bend: 0.1 },
    ],
    arms: [
      { rel: [-0.03, -0.5, -0.02], hint: [-0.3, -0.2, 0.9], slack: 0.97 },
      { rel: [0.14, 0.5, -0.12], hint: [1, 0.2, 0.7], slack: 0.93 },
    ],
  },
  // Both arms up, elbows out, fists above the head.
  cheeringBoth: {
    smile: true,
    pitch: 0.12,
    drop: 0.015,
    feet: [
      { x: -0.14, z: 0, turn: 0.35 },
      { x: 0.14, z: -0.02, turn: -0.35 },
    ],
    arms: [
      { rel: [-0.17, 0.5, -0.1], hint: [-1, 0.2, 0.7], slack: 0.93 },
      { rel: [0.2, 0.46, -0.06], hint: [1, 0.2, 0.7], slack: 0.9 },
    ],
  },
  // Tipped forward over the barrier, the forearms resting on its top (set from its height at build).
  leaning: {
    pitch: -0.3,
    drop: 0.17,
    feet: [
      { x: -0.12, z: 0.05, turn: 0.2 },
      { x: 0.13, z: -0.12, turn: -0.2, bend: 0.2 },
    ],
    arms: [
      { abs: [-0.17, 0, -0.4], hint: [-0.6, -0.8, 0.2], slack: 1 },
      { abs: [0.2, 0, -0.42], hint: [0.6, -0.8, 0.2], slack: 1 },
    ],
  },
  // The road-side (right) arm out ahead and a little down, the bottle in the hand; the left at the side.
  offering: {
    pitch: 0.0,
    drop: 0.02,
    feet: [
      { x: -0.12, z: 0.02, turn: 0.3 },
      { x: 0.13, z: -0.1, turn: -0.15, bend: 0.1 },
    ],
    arms: [
      { rel: [-0.02, -0.5, -0.04], hint: [-0.4, -0.2, 0.9], slack: 0.97 },
      { rel: [0.04, -0.2, -0.5], hint: [0.5, -0.8, 0.3], slack: 0.95 },
    ],
    bottle: { hand: 1, color: 0 },
  },
};

const shoeRest = (() => {
  const g = shoeLump(RIG, PERSON_DETAIL.shoe).build();
  g.computeBoundingBox();
  return -g.boundingBox!.min.y;
})();

/** The ankle's height over the sole, figure meters. */
export const ANKLE_HEIGHT = shoeRest;

const LEG = RIG.thigh + RIG.shin;
/** The straight leg is nearly straight; the other has a slight bend at the knee. */
const STRAIGHT = 0.997;
const BENT = 0.972;

/** The shoulder joint in torso space (the rider's own). */
const shoulderLocal = (s: number): Vector3 =>
  new Vector3(s * SHOULDER.x * RIG.chunkX, SHOULDER.y * RIG.torsoLen, SHOULDER.z * RIG.torsoLen);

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
  add(g: BufferGeometry, m: Matrix4): void {
    const c = g.clone().applyMatrix4(m);
    const base = this.pos.length / 3;
    for (const [attr, out] of [
      ['position', this.pos],
      ['normal', this.nor],
      ['color', this.col],
    ] as const) {
      const a = c.getAttribute(attr);
      for (let i = 0; i < a.count; i++) out.push(a.getX(i), a.getY(i), a.getZ(i));
    }
    const index = c.getIndex()!;
    for (let i = 0; i < index.count; i++) this.idx.push(base + index.getX(i));
  }
  build(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}

const at = (v: Vector3 | readonly number[]): Matrix4 => {
  const p = v instanceof Vector3 ? v : new Vector3(v[0], v[1], v[2]);
  return new Matrix4().makeTranslation(p.x, p.y, p.z);
};
const down = (from: Vector3, to: Vector3): Matrix4 =>
  new Matrix4().compose(from, quatFromDown(to.clone().sub(from)), new Vector3(1, 1, 1));

export interface FigureExtras {
  /** The helmet and glasses of a rider who got off (a rider's head kit). */
  readonly helmet?: number;
  /** Another head in place of the rider's (its lump in the head's frame, scale and lift, see friendHead.ts). */
  readonly head?: { lump: Lump; scale: number; lift: number };
  /** Hand targets in the figure's space, overriding the pose's arms. */
  readonly hands?: readonly [Vec3, Vec3];
  /** Hands held at a bar-like thing: the elbow hints. */
  readonly bare?: boolean;
}

/** The pose's hands and where they end up, for tests and for placing things in them. */
export interface FigureJoints {
  readonly hands: readonly [Vector3, Vector3];
  readonly feet: readonly [Vector3, Vector3];
  readonly knees: readonly [Vector3, Vector3];
  readonly head: Vector3;
  readonly shoulders: readonly [Vector3, Vector3];
}

/**
 * The figure, facing -z at the rider's own scale (feet at y = 0), as one geometry; `joints` says
 * where the hands and feet are. `barrierTop` is where the leaning forearms rest (figure meters).
 */
export function buildFigure(
  spec: FigureSpec,
  look: Look,
  options: { barrierTop?: number; extras?: FigureExtras; bottle?: number; far?: boolean } = {},
): { geometry: BufferGeometry; joints: FigureJoints } {
  const rig = { ...RIG, skin: look.skin };
  const kit: Kit = {
    jersey: bolder(look.jersey, RIG.style),
    shorts: bolder(look.trousers, RIG.style),
    helmet: options.extras?.helmet ?? 0,
  };
  const D = options.far ? PERSON_DETAIL_FAR : PERSON_DETAIL;
  const key = (name: string, extra = ''): string =>
    `${options.far ? 'far' : 'near'}|${name}|${look.skin}|${look.jersey}|${look.trousers}|${look.long}|${look.hair}|${look.cap ?? 0}|${look.shoe}|${extra}`;
  const m = new Merge();

  // The legs: the weight on the straight one, its ankle on its spot and the hip over it; the other
  // foot comes in as far as its knee needs to bend a little.
  const hipX = (i: number): number => (i === 0 ? -1 : 1) * rig.hipX;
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
  const hipY =
    (bentOne < 0
      ? Math.min(dropHip(0, STRAIGHT), dropHip(1, STRAIGHT))
      : dropHip(support, STRAIGHT)) - spec.drop;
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
  [0, 1].forEach((i) => {
    const hip = hips[i]!;
    const ankle = feet[i]!;
    const s = i === 0 ? -1 : 1;
    const leg = solveArm([hip.x, hip.y, hip.z], [ankle.x, ankle.y, ankle.z], RIG.thigh, RIG.shin, [
      s * 0.12,
      0,
      -1,
    ]);
    const knee = new Vector3(...leg.elbow);
    kneeAt.push(knee);
    const ankleAt = new Vector3(...leg.hand);
    m.add(
      part(key('thigh'), () => thighLump(kit, rig, D.leg, look.long)),
      down(hip, knee),
    );
    m.add(
      part(key('shin'), () => shinLump(rig, D.leg, look.long ? kit.shorts : undefined)),
      down(knee, ankleAt),
    );
    m.add(
      part(key('shoe'), () => shoeLump(rig, D.shoe, look.shoe)),
      at(ankleAt).multiply(new Matrix4().makeRotationY(spec.feet[i]!.turn)),
    );
  });

  // The torso stands on the pelvis between the hips, tipped by the pose.
  const torso = new Matrix4()
    .makeTranslation(0, hipY, -0.02)
    .multiply(new Matrix4().makeRotationX(spec.pitch));
  m.add(
    part(key('body'), () => bodyLump(kit, rig, D.body)),
    torso,
  );
  // The head on its pivot, level against the torso's pitch.
  const hair: HeadHair = {
    color: look.hair,
    ...(look.cap === undefined ? {} : { cap: look.cap }),
    ...(spec.smile ? { smile: true } : {}),
  };
  const other = options.extras?.head;
  const headScale = other?.scale ?? RIG.head;
  const headLocal = new Matrix4()
    .makeTranslation(0, RIG.headPivot + (other?.lift ?? 0), HEAD_Z)
    .multiply(new Matrix4().makeRotationX(-spec.pitch * 0.7 + (spec.head ?? 0)))
    .multiply(new Matrix4().makeScale(headScale, headScale, headScale));
  const headMatrix = torso.clone().multiply(headLocal);
  m.add(
    other
      ? part(key('otherhead'), () => other.lump)
      : part(
          key(
            'head',
            options.extras?.helmet === undefined ? (spec.smile ? 'smile' : 'bare') : 'helmet',
          ),
          () => headLump(kit, rig, D.head, options.extras?.helmet === undefined ? hair : undefined),
        ),
    headMatrix,
  );
  if (options.extras?.helmet !== undefined && !other) {
    m.add(
      part(key('helmet'), () => helmetLump(kit, 8, 3)),
      headMatrix,
    );
  }

  // The arms: each hand to its spot, the elbow bent the way the pose says.
  const shoulders = [-1, 1].map((s) => shoulderLocal(s).applyMatrix4(torso));
  const hands: Vector3[] = [];
  [0, 1].forEach((i) => {
    const arm = spec.arms[i]!;
    const shoulder = shoulders[i]!;
    let target: Vec3;
    if (options.extras?.hands) target = options.extras.hands[i]!;
    else if (arm.abs) target = [arm.abs[0], arm.abs[1] || (options.barrierTop ?? 0.7), arm.abs[2]];
    else target = [shoulder.x + arm.rel![0], shoulder.y + arm.rel![1], shoulder.z + arm.rel![2]];
    const slack = arm.slack ?? 1;
    const to = new Vector3(...target);
    const from = shoulder;
    const reach = (UPPER_ARM + FOREARM) * slack;
    const d = to.clone().sub(from);
    if (d.length() > reach) to.copy(from).addScaledVector(d.normalize(), reach);
    const sol = solveArm(
      [from.x, from.y, from.z],
      [to.x, to.y, to.z],
      UPPER_ARM,
      FOREARM,
      arm.hint,
    );
    const elbow = new Vector3(...sol.elbow);
    const hand = new Vector3(...sol.hand);
    m.add(
      part(key('upper'), () => upperArmLump(kit, rig, D.arm)),
      down(from, elbow),
    );
    m.add(
      part(key('fore'), () => forearmLump(rig, D.arm)),
      down(elbow, hand),
    );
    hands.push(hand);
  });

  if (spec.bottle) {
    const hand = hands[spec.bottle.hand]!;
    const colors = [0xe8e4d6, 0x2f8fd8, 0xe0a812];
    const color = colors[(options.bottle ?? spec.bottle.color) % colors.length]!;
    m.add(
      part(`bottle|${color}`, () => {
        const lump = new Lump();
        lump.loft(
          tubeRings(
            [0, -0.09, 0],
            [0, 0.09, 0],
            [
              { t: 0, r: 0.034, color },
              { t: 0.66, r: 0.034, color },
              { t: 0.7, r: 0.03, color: 0x2a2d30 },
              { t: 1, r: 0.016, color: 0x2a2d30 },
            ],
            { start: true, end: true },
          ),
          6,
        );
        return lump;
      }),
      at(hand),
    );
  }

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
      feet: [sc(feet[0]!), sc(feet[1]!)],
      knees: [sc(kneeAt[0]!), sc(kneeAt[1]!)],
      head: sc(new Vector3().setFromMatrixPosition(headMatrix)),
      shoulders: [sc(shoulders[0]!), sc(shoulders[1]!)],
    },
  };
}

/** The riders' own scale in the world: actor, round and the figure's grow. */
export const PERSON_SCALE = ACTOR_SCALE * ROUND_SCALE * RIG.grow;

const BODY_BUILDS = [
  { height: 1.0, build: 1.0 },
  { height: 1.04, build: 1.05 },
  { height: 0.96, build: 0.95 },
  { height: 1.0, build: 1.07 },
] as const;
const HAIRS = [0x3c2c20, 0x6b4a2c, 0xa8864f, 0xa8532a] as const;
const SKINS = [RIG.skin, 0xb98260, 0x8f5f45] as const;

/** A person's look from the shirt index: six shirts, four builds, four hair colors, a cap on one in three. */
export function lookOf(shirt: number): Look {
  const k = ((shirt % SHIRTS.length) + SHIRTS.length) % SHIRTS.length;
  const body = BODY_BUILDS[k % BODY_BUILDS.length]!;
  const look: Look = {
    skin: SKINS[k % 3 === 2 ? 1 : k % 5 === 4 ? 2 : 0] as number,
    jersey: SHIRTS[k] as number,
    trousers: k % 2 === 0 ? PROP.jeans : PROP.shorts,
    long: k % 2 === 0,
    hair: HAIRS[k % HAIRS.length] as number,
    shoe: k % 2 === 0 ? 0x3a3d42 : 0xfbfbf8,
    build: body.build,
    height: body.height,
  };
  return k % 3 === 1 ? { ...look, cap: SHIRTS[(k + 3) % SHIRTS.length] as number } : look;
}

const figures = new Map<string, ReturnType<typeof buildFigure>>();

/** The person for a pose and a shirt, at the rider's scale, feet at y = 0, facing -z. Built once. */
export function personFigure(
  pose: PersonPose,
  shirt: number,
  bottle = 0,
  barrierTop = 0.7,
  far = false,
) {
  const key = `${pose}|${shirt}|${bottle}|${barrierTop}|${far}`;
  let f = figures.get(key);
  if (!f) {
    f = buildFigure(POSES[pose], lookOf(shirt), { barrierTop, bottle, far });
    figures.set(key, f);
  }
  return f;
}
