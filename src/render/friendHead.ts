import { blobRings, Lump, tubeRings, type Ring, type V3 } from './lump';
import { headLump, rigFor, type RoundRig } from './riderRound';

/*
 * The caricature head for the broken-bike rider: a big, friendly, square-jawed head with short
 * tousled hair and an M-shaped hairline, built the way the riders' heads are (one smooth egg of
 * rings, in the head's own frame, -z the face) and then reshaped: a wider jaw than temples, a full
 * flat chin, ruddy cheeks, low straight brows, small eyes with a white beside each, a short wedge of
 * a nose, a half-smile, ears that stand out, a lumpy cap of hair with raised tufts. Flat colors only.
 */

const HAIR = 0x7a4e26;
const HAIR_TOP = 0x8f6434;
const RUDDY = 0xe58f86;
const EYE_WHITE = 0xf4f1ea;
const DARK = 0x2a2018;
const MOUTH = 0x8c3a30;
const HAIR_THICKNESS = 0.02;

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

/** Angle around the head from the face (0 at the nose, pi at the back of the head). */
const fromFace = (a: number): number => {
  const d = Math.abs((((a + Math.PI / 2) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2));
  return d > Math.PI ? Math.PI * 2 - d : d;
};

/** Where the hair starts: low at the middle of the brow, receding at both temples (the M), down to a clean nape. */
const HAIRLINE: readonly [number, number][] = [
  [0, 0.07],
  [0.3, 0.074],
  [0.62, 0.104],
  [0.85, 0.094],
  [1.1, 0.045],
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
  const skinRing = (row: readonly [number, number, number, number]): Ring => {
    const [y, rx, rz, cz] = row;
    const cheek = y < 0.02 && y > -0.075;
    return {
      c: [0, y, cz],
      u: [rx, 0, 0],
      v: [0, 0, rz],
      color: (a: number) => (cheek && fromFace(a) < 0.95 && fromFace(a) > 0.25 ? RUDDY : skin),
    };
  };
  lump.loft(PROFILE.map(skinRing), SIDES);

  // The hair: the head's own rings stood off the skull wherever the hairline is below the row.
  const rows = [0.115, 0.103, 0.088, 0.074, 0.05, 0.0, -0.05];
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
  // Tufts: five little raised locks on the crown, leaning this way and that.
  const tufts: [number, number, number, number, number][] = [
    [0.0, 0.13, 0.0, 0.0, 0.05],
    [-0.035, 0.125, -0.025, -0.4, 0.045],
    [0.04, 0.123, -0.02, 0.5, 0.04],
    [-0.03, 0.12, 0.035, -0.5, 0.045],
    [0.035, 0.118, 0.04, 0.4, 0.04],
  ];
  for (const [x, y, z, lean, len] of tufts) {
    lump.loft(
      tubeRings(
        [x, y - 0.012, z],
        [x + Math.sin(lean) * len, y - 0.012 + Math.cos(lean * 0.5) * len * 0.8, z - 0.01],
        [
          { t: 0, r: 0.017, color: HAIR_TOP },
          { t: 1, r: 0.004, color: HAIR_TOP },
        ],
        { end: true },
      ),
      4,
    );
  }

  // The face: front points sit on the skull.
  const front = (y: number): number => skullAt(y).cz - skullAt(y).rz;
  // Brows: two low straight dark bars.
  for (const s of [-1, 1]) {
    lump.loft(
      tubeRings(
        [s * 0.012, 0.048, front(0.048) - 0.003],
        [s * 0.058, 0.046, front(0.046) + 0.006],
        [
          { t: 0, r: 0.0065, color: DARK },
          { t: 1, r: 0.0065, color: DARK },
        ],
        { end: true },
      ),
      4,
    );
    // An eye: a small dark disc with a white facet toward the temple.
    lump.loft(
      blobRings([s * 0.03, 0.022, front(0.022) - 0.001], [0.0085, 0.009, 0.004], 2, DARK),
      5,
    );
    lump.loft(
      blobRings([s * 0.047, 0.022, front(0.022) + 0.004], [0.007, 0.0085, 0.003], 2, EYE_WHITE),
      5,
    );
  }
  // The nose: a short straight wedge with a ruddy tip.
  lump.loft(
    tubeRings(
      [0, 0.025, front(0.025) + 0.002],
      [0, -0.028, front(-0.028) - 0.02],
      [
        { t: 0, r: 0.009, color: skin },
        { t: 1, r: 0.016, color: skin },
      ],
      { end: true },
    ),
    5,
  );
  lump.loft(blobRings([0, -0.03, front(-0.03) - 0.021], [0.017, 0.012, 0.012], 2, RUDDY), 6);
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
