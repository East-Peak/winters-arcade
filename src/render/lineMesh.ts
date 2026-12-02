import type { Vec3 } from './meshBuilder';
import { POLE_ARM_HEIGHT, utilityPole } from './props/poles';
import type { BufferGeometry } from 'three';
import { PERSON_SCALE } from './personBody';
import { shade } from './riderRound';
import { beam, type PropBuilder } from './props/propKit';
import { steelPostLump, wirePostLump } from './props/roadKit';
import { PROP } from './props/propPalette';
import { stringWire } from './props/propKit';
import type { Line, LinePoint } from './lines';

const WIRE_FENCE = { post: 1.2, strands: [0.45, 0.8, 1.15], thick: 0.04, color: PROP.wire };
const RAIL_FENCE = { post: 1.3, strands: [0.6, 1.05], thick: 0.14, color: PROP.postWeathered };
/** Where the wire sits on the insulators, across the crossarm: the same as a pole of the library. */
const PIN_X = [-1.0, 0, 1.0] as const;
const PIN_TOP = POLE_ARM_HEIGHT + 0.07 + 0.18;
/** How far a pole line's wire sags at mid-span, metres. */
const SAG = 0.7;

/** Draws one piece of a chain between two points, into the tile that holds `at`. */
export type TileOf = (x: number, z: number) => PropBuilder;

/** What the riders' scale does to a fence's or a rail's height and thickness (the spacing stays). */
const S = PERSON_SCALE;

const cached = new Map<string, { near: BufferGeometry; far: BufferGeometry }>();
const lumpPair = (
  key: string,
  make: (near: boolean) => { build(): BufferGeometry },
): { near: BufferGeometry; far: BufferGeometry } => {
  let pair = cached.get(key);
  if (!pair) {
    pair = { near: make(true).build(), far: make(false).build() };
    cached.set(key, pair);
  }
  return pair;
};

/** The W-beam's cross-section: [out from the post, up from its bottom] in metres before the scale. */
const W_BEAM: readonly (readonly [number, number])[] = [
  [0, 0],
  [0.012, 0.05],
  [0.05, 0.085],
  [0.03, 0.15],
  [0.05, 0.215],
  [0.012, 0.25],
  [0, 0.3],
];

/** The direction of a chain from `p` to `q` in the plan, and the horizontal normal pointing away from the road. */
function lineFrame(p: LinePoint, q: LinePoint, side: number): { d: Vec3; away: Vec3; yaw: number } {
  const len = Math.hypot(q.x - p.x, q.z - p.z) || 1;
  const d: Vec3 = [(q.x - p.x) / len, 0, (q.z - p.z) / len];
  // (-dz, dx) is the right of the way along; the road is on the left of a right-hand line.
  const right: Vec3 = [-d[2], 0, d[0]];
  return { d, away: [right[0] * side, 0, right[2] * side], yaw: Math.atan2(d[0], d[2]) };
}

/** One piece of a guardrail from post to post: the W-beam with a back plate, a block-out and a reflector tab. */
export function guardPiece(
  tile: PropBuilder,
  p: LinePoint,
  q: LinePoint,
  side: number,
  k: number,
): void {
  const { away, d, yaw } = lineFrame(p, q, side);
  const y0 = 0.62 * S - 0.15 * S;
  const at = (pt: LinePoint, out: number, up: number): Vec3 => [
    pt.x - away[0] * out * S,
    pt.y + y0 + up * S,
    pt.z - away[2] * out * S,
  ];
  // The profile, one quad a segment, facing the road; and the flat back.
  for (let i = 0; i + 1 < W_BEAM.length; i++) {
    const [a, b] = [W_BEAM[i]!, W_BEAM[i + 1]!];
    tile.quad(
      at(p, a[0], a[1]),
      at(q, a[0], a[1]),
      at(q, b[0], b[1]),
      at(p, b[0], b[1]),
      PROP.galvanized,
      i % 2 === 0 ? 1 : 0.88,
    );
  }
  const back = (pt: LinePoint, up: number): Vec3 => at(pt, -0.01, up);
  tile.quad(back(q, 0), back(p, 0), back(p, 0.3), back(q, 0.3), shade(PROP.galvanized, 0.8));
  // A block-out between the post and the beam, and a reflector tab on every third post.
  const mid: Vec3 = [p.x + away[0] * 0.07 * S, p.y + y0 + 0.15 * S, p.z + away[2] * 0.07 * S];
  tile.box(mid, [0.08 * S, 0.22 * S, 0.1 * S], PROP.steelDark, yaw + Math.PI / 2);
  if (k % 3 === 0) {
    const t = at(p, 0.05, 0.265);
    const e = 0.05 * S;
    tile.quad(
      [t[0] - d[0] * e, t[1], t[2] - d[2] * e],
      [t[0] + d[0] * e, t[1], t[2] + d[2] * e],
      [t[0] + d[0] * e, t[1] + 2 * e, t[2] + d[2] * e],
      [t[0] - d[0] * e, t[1] + 2 * e, t[2] - d[2] * e],
      PROP.reflector,
    );
  }
}

/** A guardrail post at the foot of `p`: round steel with a rounded cap, at the riders' scale. */
export function guardPost(tile: PropBuilder, p: LinePoint): void {
  const { near, far } = lumpPair('steelPost', steelPostLump);
  tile.at([p.x, p.y, p.z], 0, () => {
    tile.placeObject(near, S, far);
  });
}

/** A guardrail chain: a round steel post at every point and a W-beam from post to post. */
function addGuard(tileOf: TileOf, line: Line): void {
  const { points } = line;
  points.forEach((p, i) => {
    guardPost(tileOf(p.x, p.z), p);
    const q = points[i + 1];
    if (q) guardPiece(tileOf((p.x + q.x) / 2, (p.z + q.z) / 2), p, q, line.side, i);
  });
}

/** A fence chain: a post at every point, strands from post to post, each end exactly on a post. */
function addFence(tileOf: TileOf, line: Line): void {
  const wire = line.kind === 'wire';
  const style = wire ? WIRE_FENCE : RAIL_FENCE;
  const postColor = wire ? PROP.postWeathered : PROP.postWood;
  const { points } = line;
  points.forEach((p, i) => {
    const tile = tileOf(p.x, p.z);
    if (wire) {
      // A round post with a domed cap; now and then one leans a little.
      const { near, far } = lumpPair('wirePost', wirePostLump);
      const lean: [number, number] = i % 7 === 3 ? [0.05, -0.06] : [0, 0];
      tile.at([p.x, p.y, p.z], 0, () => {
        tile.placeObject(near, S, far, lean);
      });
    } else {
      tile.cone([p.x, p.y, p.z], 0.07 * S, 0.05 * S, style.post * S, 4, postColor);
    }
    const q = points[i + 1];
    if (!q) return;
    const piece = tileOf((p.x + q.x) / 2, (p.z + q.z) / 2);
    const { away, d } = lineFrame(p, q, line.side);
    for (const y of style.strands) {
      const h = y * S;
      if (wire) {
        // A strand sags between the posts (two pieces, lowest at the middle), seen from both sides.
        const lo = h - (style.thick * S) / 2;
        const hi = h + (style.thick * S) / 2;
        const sag = 0.07 * S;
        const m = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 - sag, z: (p.z + q.z) / 2 };
        const run = (
          a: { x: number; y: number; z: number },
          b: { x: number; y: number; z: number },
        ): void => {
          const pts: Vec3[] = [
            [a.x, a.y + lo, a.z],
            [a.x, a.y + hi, a.z],
            [b.x, b.y + hi, b.z],
            [b.x, b.y + lo, b.z],
          ];
          piece.quad(pts[0]!, pts[1]!, pts[2]!, pts[3]!, style.color);
          piece.quad(pts[3]!, pts[2]!, pts[1]!, pts[0]!, style.color);
        };
        run(p, m);
        run(m, q);
        // A staple on the post where the strand is fixed: a dark tab on the post's far face.
        const s0: Vec3 = [p.x + d[0] * 0.05 * S, p.y + h - 0.03 * S, p.z + d[2] * 0.05 * S];
        const tab = 0.045 * S;
        piece.quad(
          [s0[0] - away[0] * tab, s0[1], s0[2] - away[2] * tab],
          [s0[0] + away[0] * tab, s0[1], s0[2] + away[2] * tab],
          [s0[0] + away[0] * tab, s0[1] + tab * 1.6, s0[2] + away[2] * tab],
          [s0[0] - away[0] * tab, s0[1] + tab * 1.6, s0[2] - away[2] * tab],
          PROP.steelDark,
        );
      } else {
        // A rail board: a real board with thickness, nailed to the face of each post.
        beam(
          piece,
          [p.x, p.y + h, p.z],
          [q.x, q.y + h, q.z],
          0.05 * S,
          style.thick * S,
          style.color,
          true,
        );
        const nail = 0.03 * S;
        for (const [pt, dir] of [
          [p, 1],
          [q, -1],
        ] as const) {
          const n: Vec3 = [pt.x - away[0] * 0.03 * S, pt.y + h, pt.z - away[2] * 0.03 * S];
          const along = [d[0] * dir * 0.18 * S, d[2] * dir * 0.18 * S] as const;
          for (const off of [-0.04 * S, 0.04 * S]) {
            const c: Vec3 = [n[0] + along[0] * 0.2, n[1] + off, n[2] + along[1] * 0.2];
            piece.quad(
              [c[0] - d[0] * nail, c[1], c[2] - d[2] * nail],
              [c[0] + d[0] * nail, c[1], c[2] + d[2] * nail],
              [c[0] + d[0] * nail, c[1] + nail, c[2] + d[2] * nail],
              [c[0] - d[0] * nail, c[1] + nail, c[2] - d[2] * nail],
              PROP.steelDark,
            );
          }
        }
      }
    }
  });
}

/** A pole line: upright poles, each turned square to the line, three wires from pole to pole. */
function addPoles(tileOf: TileOf, line: Line): void {
  const { points } = line;
  const crossarm = points.map((p, i) => {
    const [a, b] = [points[Math.max(0, i - 1)]!, points[Math.min(points.length - 1, i + 1)]!];
    const yaw = Math.atan2(b.x - a.x, b.z - a.z);
    return { yaw, x: Math.cos(yaw), z: -Math.sin(yaw) };
  });
  points.forEach((p, i) => {
    const tile = tileOf(p.x, p.z);
    tile.at([p.x, p.y, p.z], crossarm[i]!.yaw, () => utilityPole(tile));
    const q = points[i + 1];
    if (!q) return;
    const piece = tileOf((p.x + q.x) / 2, (p.z + q.z) / 2);
    for (const pin of PIN_X) {
      const end = (pt: LinePoint, k: number): Vec3 => [
        pt.x + crossarm[k]!.x * pin,
        pt.y + PIN_TOP,
        pt.z + crossarm[k]!.z * pin,
      ];
      stringWire(piece, end(p, i), end(q, i + 1), SAG, 3, PROP.wire);
    }
  });
}

/** Draws a chain: fences and pole lines. */
export function addLine(tileOf: TileOf, line: Line): void {
  if (line.kind === 'guard') addGuard(tileOf, line);
  else if (line.kind === 'pole') addPoles(tileOf, line);
  else addFence(tileOf, line);
}
