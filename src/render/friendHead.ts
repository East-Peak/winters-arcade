import { Color } from 'three';
import { blobRings, Lump, tubeRings, type Ring, type V3 } from './lump';
import { headLump, rigFor, type RoundRig } from './riderRound';

/*
 * The caricature head for the broken-bike rider: a big, friendly, square-jawed head with short
 * tousled hair and an M-shaped hairline, built the way the riders' heads are (one smooth egg of
 * rings, in the head's own frame, -z the face) and then reshaped: a wider jaw than temples, a full
 * flat chin, ruddy cheeks, low straight brows, small eyes with a white beside each, a short wedge of
 * a nose, a half-smile, ears that stand out, a lumpy cap of hair with raised tufts. Flat colors only.
 */

const HAIR = 0x5a3719;
const HAIR_TOP = 0x724c26;
const RUDDY = 0xe58f86;
const EYE_WHITE = 0xf4f1ea;
const DARK = 0x2a2018;
const MOUTH = 0x8c3a30;
const HAIR_THICKNESS = 0.022;

/** Skull rows, top to bottom: y, half-width, half-depth, depth centre. The jaw is wider than the temples. */
const PROFILE: readonly [number, number, number, number][] = [
  [0.115, 0, 0, 0],
  [0.105, 0.045, 0.058, 0],
  [0.085, 0.07, 0.086, 0],
  [0.055, 0.079, 0.094, 0],
  [0.015, 0.082, 0.096, 0],
  [-0.025, 0.088, 0.093, -0.004],
  [-0.06, 0.09, 0.086, -0.01],
  [-0.088, 0.08, 0.076, -0.02],
  [-0.108, 0.058, 0.058, -0.03],
  [-0.116, 0.034, 0.04, -0.036],
  [-0.12, 0, 0, -0.038],
];

/** The skull at height y: half-width, half-depth and the depth centre, between the rows. */
function skullAt(y: number): { rx: number; rz: number; cz: number } {
  for (let i = 0; i + 1 < PROFILE.length; i++) {
    const a = PROFILE[i]!;
    const b = PROFILE[i + 1]!;
    if (y >= b[0]) {
      const t = (y - a[0]) / (b[0] - a[0]);
      return {
        rx: a[1] + (b[1] - a[1]) * t,
        rz: a[2] + (b[2] - a[2]) * t,
        cz: a[3] + (b[3] - a[3]) * t,
      };
    }
  }
  return { rx: 0, rz: 0, cz: PROFILE[PROFILE.length - 1]![3] };
}

/** A round flat disc on the face: centre (x, y) at depth z, radius r, thickness t. */
function disc(
  lump: Lump,
  at: readonly [number, number],
  z: number,
  r: number,
  t: number,
  color: number,
  sides: number,
): void {
  lump.loft(
    tubeRings(
      [at[0], at[1], z + t / 2],
      [at[0], at[1], z - t / 2],
      [
        { t: 0, r, color },
        { t: 1, r, color },
      ],
      { start: true, end: true },
    ),
    sides,
  );
}

const mixer = new Color();
const mixed = new Color();
/** A color part of the way from `a` to `b`. */
function mix(a: number, b: number, t: number): number {
  return mixer.setHex(a).lerp(mixed.setHex(b), t).getHex();
}

/** Angle around the head from the face (0 at the nose, pi at the back of the head). */
const fromFace = (a: number): number => {
  const d = Math.abs((((a + Math.PI / 2) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2));
  return d > Math.PI ? Math.PI * 2 - d : d;
};

/** Where the hair starts: low at the middle of the brow, receding at both temples (the M), down to a clean nape. */
const HAIRLINE: readonly [number, number][] = [
  [0, 0.076],
  [0.3, 0.078],
  [0.6, 0.113],
  [0.9, 0.106],
  [1.15, 0.05],
  [1.45, 0.01],
  [2.0, -0.02],
  [2.6, -0.05],
  [3.15, -0.055],
];
const hairlineAt = (phi: number): number => {
  for (let i = 0; i + 1 < HAIRLINE.length; i++) {
    const [p0, y0] = HAIRLINE[i]!;
    const [p1, y1] = HAIRLINE[i + 1]!;
    if (phi <= p1) return y0 + ((y1 - y0) * (phi - p0)) / (p1 - p0);
  }
  return HAIRLINE[HAIRLINE.length - 1]![1];
};

const SIDES = 12;

export interface FriendHead {
  readonly lump: Lump;
  /** Scale of the head group so it is `FRIEND_HEAD_SCALE` times the rider's head. */
  readonly scale: number;
  /** Lift of the head group, so the chin sits where the rider's own chin does. */
  readonly lift: number;
}

/** How much bigger than the rider's head: a bobblehead. */
export const FRIEND_HEAD_SCALE = 1.7;

/** The unscaled lump, in the head's frame (life size), and its measure. */
function build(rig: RoundRig): Lump {
  const lump = new Lump();
  const skin = rig.skin;
  // The skull and jaw: one smooth egg; cheeks and the nose's end ruddy.
  // The cheeks are colour only: a soft round patch of pink on the facets themselves, two tones fading out.
  const blush = (y: number, a: number): number => {
    const phi = fromFace(a);
    const dy = y + 0.03;
    // A round patch (in metres on the face) on each cheek, 0.55 of a turn off the nose.
    const d = Math.hypot((phi - 0.62) * 0.09, dy);
    const t = d < 0.02 ? 1 : d < 0.042 ? 0.5 : 0;
    return t === 0 ? skin : mix(skin, RUDDY, t);
  };
  const skinRing = (row: readonly [number, number, number, number]): Ring => {
    const [y, rx, rz, cz] = row;
    return { c: [0, y, cz], u: [rx, 0, 0], v: [0, 0, rz], color: (a: number) => blush(y, a) };
  };
  lump.loft(PROFILE.map(skinRing), SIDES);

  // The hair: the head's own rings stood off the skull wherever the hairline is below the row.
  const rows = [0.115, 0.108, 0.096, 0.082, 0.066, 0.03, -0.05];
  lump.loft(
    rows.map((y, i): Ring => {
      const { rx, rz, cz } = skullAt(y);
      const on = (a: number): boolean => i === 0 || y >= hairlineAt(fromFace(a)) - 1e-6;
      return {
        c: [0, y + (i === 0 ? HAIR_THICKNESS : 0), cz],
        u: [Math.max(rx, 1e-4), 0, 0],
        v: [0, 0, Math.max(rz, 1e-4)],
        color: (a: number) => (on(a) ? (i <= 2 ? HAIR_TOP : HAIR) : skin),
        shape: (a: number): readonly [number, number] => {
          const k = i === 0 || !on(a) ? 0 : HAIR_THICKNESS;
          return [
            Math.cos(a) * (1 + k / Math.max(rx, 1e-4)),
            Math.sin(a) * (1 + k / Math.max(rz, 1e-4)),
          ];
        },
      };
    }),
    SIDES,
  );
  // Tousled hair: six low, soft bumps on the crown, leaning a little forward; no points.
  const bumps: [number, number, number, number][] = [
    [0.0, 0.128, -0.035, 0.03],
    [-0.042, 0.122, -0.01, 0.028],
    [0.042, 0.122, -0.012, 0.028],
    [-0.025, 0.126, 0.03, 0.03],
    [0.027, 0.125, 0.032, 0.03],
    [0.0, 0.13, 0.0, 0.026],
  ];
  for (const [x, y, z, r] of bumps) {
    lump.loft(blobRings([x, y, z - 0.004], [r, 0.014, r * 0.95], 2, HAIR_TOP), 5);
  }

  // The face: front points sit on the skull.
  const front = (y: number): number => skullAt(y).cz - skullAt(y).rz;
  // A brow ridge standing forward of the eyes, and the dark brows low and straight on it.
  lump.loft(
    tubeRings(
      [-0.066, 0.05, front(0.05) + 0.001],
      [0.066, 0.05, front(0.05) + 0.001],
      [
        { t: 0, r: 0.011, color: skin },
        { t: 0.5, r: 0.013, color: skin },
        { t: 1, r: 0.011, color: skin },
      ],
      { start: true, end: true },
    ),
    5,
  );
  for (const s of [-1, 1]) {
    lump.loft(
      tubeRings(
        [s * 0.012, 0.047, front(0.047) - 0.011],
        [s * 0.06, 0.045, front(0.045) - 0.005],
        [
          { t: 0, r: 0.0075, color: DARK },
          { t: 1, r: 0.0075, color: DARK },
        ],
        { end: true },
      ),
      4,
    );
    // An eye: a round dark disc with a white one beside it toward the temple.
    disc(lump, [s * 0.03, 0.018], front(0.018), 0.016, 0.006, DARK, 7);
    disc(lump, [s * 0.053, 0.018], front(0.018) + 0.002, 0.011, 0.006, EYE_WHITE, 6);
  }
  // The nose: a clear wedge standing out, its end ruddy.
  lump.loft(
    tubeRings(
      [0, 0.03, front(0.03) + 0.002],
      [0, -0.026, front(-0.026) - 0.034],
      [
        { t: 0, r: 0.008, color: skin },
        { t: 1, r: 0.02, color: skin },
      ],
      { end: true },
    ),
    5,
  );
  lump.loft(blobRings([0, -0.03, front(-0.03) - 0.034], [0.02, 0.014, 0.014], 2, RUDDY), 6);
  // The mouth: a thin line, the corners lifted: a slight half-smile.
  const my = -0.07;
  const mouth: V3[][] = [-1, 1].map((edge) =>
    [-0.04, -0.02, 0, 0.02, 0.04].map((x): V3 => {
      const lift = 0.012 * (x / 0.04) ** 2;
      return [x, my + lift + edge * 0.0025, front(my) - 0.002];
    }),
  );
  lump.patch(mouth, () => MOUTH, [0, 0, -1]);
  // Ears: rounded wedges standing out from the skull.
  for (const s of [-1, 1]) {
    lump.loft(blobRings([s * 0.088, 0.0, 0.0], [0.016, 0.03, 0.021], 2, skin), 6);
  }
  return lump;
}

/**
 * The friend's head and how to hang it: its scale and lift so it is 1.7 times the rider's bare head
 * (width and height) with its chin where the rider's chin is.
 */
export function friendHead(rig: RoundRig = rigFor(0.5)): FriendHead {
  const lump = build(rig);
  const own = lump.build();
  own.computeBoundingBox();
  const bare = headLump({ jersey: 0, shorts: 0, helmet: 0 }, rig).build();
  bare.computeBoundingBox();
  const h = (g: typeof own): number => g.boundingBox!.max.y - g.boundingBox!.min.y;
  const scale = (FRIEND_HEAD_SCALE * h(bare) * rig.head) / h(own);
  // The chin: the rider's bare chin (scaled by the head scale) against the friend's own.
  const lift = bare.boundingBox!.min.y * rig.head - own.boundingBox!.min.y * scale;
  return { lump, scale, lift };
}
