import { BufferGeometry, Float32BufferAttribute } from 'three';
import { HEAD_HAIR, HEAD_SKIN } from './headAtlas.generated';
import { FRIEND_HEAD_SCALE } from './friendHead';
import { blobRings, Lump, tubeRings, type Ring, type V3 } from './lump';
import { headLump, type RoundRig } from './riderRound';

/*
 * The friend's photo head: a real 3D head (its skull and jaw shaped to the outlines of the photo sheet's front
 * and profile views, a real nose, brow, chin and ears) with the photographs painted on it. Each vertex knows
 * how much of each of the four photographed views (front, the two profiles, the back) it takes, from the way
 * its surface faces, and where in each it lies (a flat projection of its own place on the head): the material
 * (photoMaterial.ts) mixes the views by those weights, under the same toon lighting as the riders.
 *
 * The head's own frame: y up, -z the face, x across, life size; the origin the centre of the skull. The numbers
 * below are the photographs' own, in metres (1425 sheet pixels to the metre, crown to chin 0.235 m); the
 * atlas script (scripts/make-head-atlas.py) cuts its windows with the same ones.
 */

/** Atlas cells: each is `CELL_SPAN` metres square, its top-left at (`X0`/`Z0`, `Y_TOP`). */
export const CELL_SPAN = 0.3;
export const Y_TOP = 0.13;
export const FRONT_X_LEFT = 0.15; // the front cell's left edge is x = +0.15 (the viewer's left is the head's +x)
export const BACK_X_LEFT = -0.15;
export const PL_Z_LEFT = -0.17;
export const PR_Z_LEFT = 0.13;
/** The cells' places in the atlas (column, row). */
export const CELL_AT = { front: [0, 0], pl: [1, 0], pr: [0, 1], back: [1, 1] } as const;

/** Where in a view's cell (u, v from its top-left, 0 to 1) a head point (x, y, z) lies. */
export function cellUv(
  view: keyof typeof CELL_AT,
  x: number,
  y: number,
  z: number,
): readonly [number, number] {
  const v = (Y_TOP - y) / CELL_SPAN;
  switch (view) {
    case 'front':
      return [(FRONT_X_LEFT - x) / CELL_SPAN, v];
    case 'back':
      return [(x - BACK_X_LEFT) / CELL_SPAN, v];
    case 'pl':
      return [(z - PL_Z_LEFT) / CELL_SPAN, v];
    case 'pr':
      return [(PR_Z_LEFT - z) / CELL_SPAN, v];
  }
}

/**
 * How much of each view a surface facing (nx, ny, nz) takes: [front, left profile, right profile, back],
 * blended softly round the head by the facing's yaw, and fading to nothing on the crown (the hair's own color)
 * and under the jaw (the skin's). The weights add up to the strength of the photo there, 0 to 1.
 */
export function viewWeights(
  nx: number,
  ny: number,
  nz: number,
  y = 1,
): [number, number, number, number] {
  const pow = (v: number): number => Math.max(0, v) ** 3;
  const w: [number, number, number, number] = [pow(-nz), pow(-nx), pow(nx), pow(nz)];
  const sum = w[0] + w[1] + w[2] + w[3];
  if (sum < 1e-6) return [0, 0, 0, 0];
  const smooth = (e0: number, e1: number, x: number): number => {
    const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
    return t * t * (3 - 2 * t);
  };
  // The crown is the hair's color only high on the head (the nose's bridge faces up too, and stays photo).
  const strength =
    (1 - smooth(0.55, 0.9, ny) * smooth(0.03, 0.08, y)) * (1 - smooth(0.7, 0.9, -ny));
  return [
    (w[0] / sum) * strength,
    (w[1] / sum) * strength,
    (w[2] / sum) * strength,
    (w[3] / sum) * strength,
  ];
}

const PX = 1 / 1425;
/** The photographs' measure of the head by row (px below the sheet's top of hair): half-width, face plane, back. */
const ROWS: readonly [number, number, number, number][] = [
  [20, 64.5, 107, 290],
  [40, 94, 75, 317],
  [60, 109, 72, 332],
  [80, 116.5, 63, 339],
  [100, 118, 53, 348],
  [120, 121.5, 46, 351],
  [140, 119, 38, 352],
  [160, 118.5, 34, 350],
  [180, 118, 33, 346],
  [200, 118, 31, 339],
  [220, 118, 31, 332],
  [240, 116, 21, 322],
  [260, 112, 16, 312],
  [280, 100, 17, 306],
  [300, 96, 19, 298],
  [320, 95, 12, 296],
  [340, 95, 28, 297],
  [352, 90, 70, 290],
  [372, 90, 100, 300],
];
/** px from the nose tip -> z in the head's frame (the skull's centre 193 px behind the nose tip; the face is -z). */
const zOf = (px: number): number => (px - 193) * PX;
/** px below the top of hair -> y in the head's frame (the crown at 0.115). */
const yOf = (t: number): number => 0.115 - (t - 14) * PX;

export const HEAD_CHIN_Y = yOf(349);
const SIDES = 28;
/** Past this far from the midline a vertex is an ear's (the skull is at most 0.086 m a side). */
const EAR_OUTSIDE = 0.0875;
const NOSE_TIP: V3 = [0, yOf(220), zOf(0)];

function skull(lump: Lump, skin: number): void {
  const row = ([t, half, zf, zb]: readonly [number, number, number, number]): Ring => {
    const [z0, z1] = [zOf(zf), zOf(zb)];
    return {
      c: [0, yOf(t), (z0 + z1) / 2],
      u: [half * PX, 0, 0],
      v: [0, 0, (z1 - z0) / 2],
      color: skin,
    };
  };
  const crown: Ring = {
    c: [0, 0.115, zOf((107 + 290) / 2)],
    u: [0, 0, 0],
    v: [0, 0, 0],
    color: HEAD_HAIR,
  };
  const neck: Ring = { c: [0, yOf(384), zOf(200)], u: [0, 0, 0], v: [0, 0, 0], color: skin };
  lump.loft([crown, ...ROWS.map(row), neck], SIDES);
}

/** The head: skull and jaw, a nose wedge, two ears. The photos give the rest. */
function headShape(): Lump {
  const lump = new Lump();
  skull(lump, HEAD_SKIN);
  // The nose: a wedge from the bridge to the tip, its sides a little under half the face's width apart.
  const bridge: V3 = [0, yOf(190), zOf(31) - 0.002];
  const base: V3 = [0, yOf(236), zOf(21)];
  lump.loft(
    tubeRings(
      bridge,
      NOSE_TIP,
      [
        { t: 0, r: 0.009, color: HEAD_SKIN },
        { t: 0.6, r: 0.014, color: HEAD_SKIN },
        { t: 1, r: 0.017, color: HEAD_SKIN },
      ],
      { end: true },
    ),
    7,
  );
  lump.loft(
    tubeRings(NOSE_TIP, base, [
      { t: 0, r: 0.013, color: HEAD_SKIN },
      { t: 1, r: 0.012, color: HEAD_SKIN },
    ]),
    7,
  );
  lump.loft(blobRings([0, yOf(228), zOf(8)], [0.016, 0.011, 0.014], 2, HEAD_SKIN), 8);
  // Ears: rounded wedges standing a little out from the skull.
  for (const s of [-1, 1]) {
    lump.loft(
      blobRings([s * 0.088, yOf(212), zOf(305 - 81)], [0.012, 0.032, 0.02], 2, HEAD_SKIN),
      8,
    );
  }
  return lump;
}

let cached: BufferGeometry | null = null;

/**
 * The photo head, in its own frame, with a `photoW` (the weights of the four views) and a `photoPos` (the
 * vertex's own place in the head's frame, which the cells are laid out in) on every vertex.
 */
export function photoHeadGeometry(): BufferGeometry {
  if (cached) return cached;
  const g = headShape().build();
  const p = g.getAttribute('position');
  const n = g.getAttribute('normal');
  const weights: number[] = [];
  const pos: number[] = [];
  const colors: number[] = [];
  for (let i = 0; i < p.count; i++) {
    const w = viewWeights(n.getX(i), n.getY(i), n.getZ(i), p.getY(i));
    // The ears stand outside the skull: they are painted from their own side only.
    if (Math.abs(p.getX(i)) > EAR_OUTSIDE) {
      const side = p.getX(i) < 0 ? 1 : 2;
      w.fill(0);
      w[side] = 1;
    }
    weights.push(...w);
    pos.push(p.getX(i), p.getY(i), p.getZ(i));
    // Where the photo fades out, the hair on the crown and the skin elsewhere.
    const hair = n.getY(i) > 0.45;
    const c = hair ? HEAD_HAIR : HEAD_SKIN;
    colors.push(((c >> 16) & 255) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255);
  }
  g.setAttribute('photoW', new Float32BufferAttribute(weights, 4));
  g.setAttribute('photoPos', new Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new Float32BufferAttribute(colors, 3));
  cached = g;
  return g;
}

/**
 * How to hang the head on a rider's neck: its scale so it is `FRIEND_HEAD_SCALE` times the rider's bare head
 * (crown to chin), and its lift so the chin is where the rider's own chin is.
 */
export function photoHeadHang(rig: RoundRig): { scale: number; lift: number } {
  const bare = headLump({ jersey: 0, shorts: 0, helmet: 0 }, rig).build();
  bare.computeBoundingBox();
  const bareHeight = (bare.boundingBox!.max.y - bare.boundingBox!.min.y) * rig.head;
  const scale = (FRIEND_HEAD_SCALE * bareHeight) / (0.115 - HEAD_CHIN_Y);
  const lift = bare.boundingBox!.min.y * rig.head - HEAD_CHIN_Y * scale;
  return { scale, lift };
}
