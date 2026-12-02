import { BufferGeometry, Float32BufferAttribute } from 'three';
import { HEAD_HAIR, HEAD_SKIN } from './headAtlas.generated';
import { FRIEND_HEAD_SCALE } from './friendHead';
import { blobRings, Lump, type Ring } from './lump';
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

/** The angle round the head, from the face, past which each view starts and stops (radians). */
export const FRONT_FULL = 0.45;
export const FRONT_ZERO = 1.1;
export const BACK_ZERO = 2.0;
export const BACK_FULL = 2.65;
/** The photo gives way to the hair's own color over this height on the crown (metres in the head's frame). */
export const CROWN_FADE: readonly [number, number] = [0.093, 0.112];

const smooth = (e0: number, e1: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

/**
 * How much of each photographed view a point of the head (in its own frame) takes: [front, left profile, right
 * profile, back], from where it lies round the skull (the angle from the face), not from a surface normal: so a
 * nose or an ear takes the same views as the skin it stands on. The front photograph falls to nothing before the
 * temple (65 degrees); the profiles own everything between there and the ear line; the back takes the rest past
 * 120 to 150. On the crown the photo fades to the hair's own color. Mirrored left to right; the weights add up
 * to the strength of the photo there (0 to 1). The material (photoMaterial.ts) repeats it per pixel.
 */
export function viewWeightsAt(x: number, y: number, z: number): [number, number, number, number] {
  const angle = Math.atan2(Math.abs(x), -z);
  const front = 1 - smooth(FRONT_FULL, FRONT_ZERO, angle);
  const back = smooth(BACK_ZERO, BACK_FULL, angle);
  const side = Math.max(0, 1 - front - back);
  const strength = 1 - smooth(CROWN_FADE[0], CROWN_FADE[1], y);
  return [
    front * strength,
    x < 0 ? side * strength : 0,
    x < 0 ? 0 : side * strength,
    back * strength,
  ];
}

const PX = 1 / 1425;
/** The photographs' measure of the head by row (px below the sheet's top of hair): half-width, face plane, back. */
const BASE: readonly [number, number, number, number][] = [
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
  [260, 110, 16, 312],
  [280, 98, 17, 306],
  [300, 80, 19, 298],
  [320, 62, 12, 290],
  [335, 42, 22, 285],
  [345, 22, 40, 280],
];
/** px from the nose tip -> z in the head's frame (the skull's centre 193 px behind the nose tip; the face is -z). */
const zOf = (px: number): number => (px - 193) * PX;
/** px below the top of hair -> y in the head's frame (the crown at 0.115). */
const yOf = (t: number): number => 0.115 - (t - 14) * PX;

export const HEAD_CHIN_Y = yOf(350);
const SIDES = 40;

/** The rows of the skull: the table, a rounded crown above it, and a row every 10 px through the nose and mouth. */
const ROWS: readonly [number, number, number, number][] = (() => {
  const rows: [number, number, number, number][] = [];
  // The crown: a quarter ellipse from the top of the hair (row 14) to the first measured row (20).
  for (const t of [15, 16.2, 17.6, 19]) {
    const k = Math.sqrt(1 - ((20 - t) / 6) ** 2);
    const [, hw, zf, zb] = BASE[0]!;
    const mid = (zf + zb) / 2;
    rows.push([t, hw * k, mid - ((zb - zf) / 2) * k, mid + ((zb - zf) / 2) * k]);
  }
  BASE.forEach((row, i) => {
    rows.push(row);
    const next = BASE[i + 1];
    if (next && row[0] >= 160 && row[0] < 260) {
      rows.push([
        row[0] + 10,
        (row[1] + next[1]) / 2,
        (row[2] + next[2]) / 2,
        (row[3] + next[3]) / 2,
      ]);
    }
  });
  return rows;
})();

/** The nose, measured from the two photographs (px): how far it stands out of the face, and half its width, by row. */
const NOSE: readonly [number, number, number][] = [
  [180, 0, 8],
  [190, 5, 9],
  [200, 13, 10],
  [210, 23, 14],
  [220, 30, 20],
  [230, 20, 27],
  [240, 3, 27],
  [250, 0, 20],
];

/** How far (metres) the nose stands out at row `t` and across `x` metres from the midline: a soft bump. */
export function noseBump(t: number, x: number): number {
  if (t <= NOSE[0]![0] || t >= NOSE[NOSE.length - 1]![0]) return 0;
  let k = 0;
  while (NOSE[k + 1]![0] < t) k++;
  const [t0, h0, w0] = NOSE[k]!;
  const [t1, h1, w1] = NOSE[k + 1]!;
  const f = (t - t0) / (t1 - t0);
  const h = (h0 + (h1 - h0) * f) * PX;
  const w = (w0 + (w1 - w0) * f) * PX;
  const u = Math.abs(x) / w;
  return u >= 1 ? 0 : h * (1 - u * u) ** 2;
}

function skull(lump: Lump): void {
  const row = ([t, half, zf, zb]: readonly [number, number, number, number]): Ring => {
    const [z0, z1] = [zOf(zf), zOf(zb)];
    const rz = (z1 - z0) / 2;
    const rx = half * PX;
    return {
      c: [0, yOf(t), (z0 + z1) / 2],
      u: [rx, 0, 0],
      v: [0, 0, rz],
      color: t <= 40 ? HEAD_HAIR : HEAD_SKIN,
      // The nose: the face's own front pushed out in a soft bump (row by row, and across by its width).
      shape: (a: number): readonly [number, number] => {
        const c = Math.cos(a);
        const s = Math.sin(a);
        if (s >= 0) return [c, s];
        return [c, s - noseBump(t, rx * c) / rz];
      },
    };
  };
  const crown: Ring = {
    c: [0, 0.115, zOf((107 + 290) / 2)],
    u: [0, 0, 0],
    v: [0, 0, 0],
    color: HEAD_HAIR,
  };
  const chin = ROWS[ROWS.length - 1]!;
  const tip: Ring = {
    c: [0, yOf(350), zOf((chin[2] + chin[3]) / 2)],
    u: [0, 0, 0],
    v: [0, 0, 0],
    color: HEAD_SKIN,
  };
  lump.loft([crown, ...ROWS.map(row), tip], SIDES);
}

/** The neck: a rounded column from inside the jaw down to the collar, painted from the photographs too. */
function neck(lump: Lump): void {
  const ring = (t: number, k = 1): Ring => ({
    c: [0, yOf(t), zOf(199.5)],
    u: [90 * PX * k, 0, 0],
    v: [0, 0, 100 * PX * k],
    color: HEAD_SKIN,
  });
  // It ends where the photographs' neck does (the collar, row 372), so it is skin from the photos all the way down.
  lump.loft([ring(290, 0.001), ring(296), ring(330), ring(371), ring(373, 0.97)], 28);
}

/** The head: skull and jaw with a soft nose bump, small ear lobes, and a neck. The photos give the rest. */
function headShape(): Lump {
  const lump = new Lump();
  skull(lump);
  neck(lump);
  // Ears: small rounded lobes close to the skull.
  for (const s of [-1, 1]) {
    lump.loft(blobRings([s * 0.0865, yOf(212), zOf(224)], [0.005, 0.029, 0.018], 2, HEAD_SKIN), 8);
  }
  return lump;
}

let cached: BufferGeometry | null = null;

/** The photo head, in its own frame, with the vertex's own place in the head's frame (`photoPos`) on every vertex. */
export function photoHeadGeometry(): BufferGeometry {
  if (cached) return cached;
  const g = headShape().build();
  const p = g.getAttribute('position');
  const pos: number[] = [];
  for (let i = 0; i < p.count; i++) pos.push(p.getX(i), p.getY(i), p.getZ(i));
  g.setAttribute('photoPos', new Float32BufferAttribute(pos, 3));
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
