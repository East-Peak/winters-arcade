import type { Vec3 } from './meshBuilder';
import { POLE_ARM_HEIGHT, utilityPole } from './props/poles';
import { beam, slab, type PropBuilder } from './props/propKit';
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

/** A guardrail chain: a steel post at every point and a galvanized beam from post to post. */
function addGuard(tileOf: TileOf, line: Line): void {
  const { points } = line;
  points.forEach((p, i) => {
    slab(
      tileOf(p.x, p.z),
      [p.x - 0.07, p.y, p.z - 0.07],
      [p.x + 0.07, p.y + 0.8, p.z + 0.07],
      PROP.steelDark,
      true,
    );
    const q = points[i + 1];
    if (q) {
      beam(
        tileOf((p.x + q.x) / 2, (p.z + q.z) / 2),
        [p.x, p.y + 0.62, p.z],
        [q.x, q.y + 0.62, q.z],
        0.08,
        0.3,
        PROP.galvanized,
        true,
      );
    }
  });
}

/** A fence chain: a post at every point, strands from post to post, each end exactly on a post. */
function addFence(tileOf: TileOf, line: Line): void {
  const style = line.kind === 'wire' ? WIRE_FENCE : RAIL_FENCE;
  const postColor = line.kind === 'wire' ? PROP.postWeathered : PROP.postWood;
  const { points } = line;
  points.forEach((p, i) => {
    const tile = tileOf(p.x, p.z);
    tile.cone([p.x, p.y, p.z], 0.07, 0.05, style.post, 4, postColor);
    const q = points[i + 1];
    if (!q) return;
    const piece = tileOf((p.x + q.x) / 2, (p.z + q.z) / 2);
    for (const y of style.strands) {
      const [lo, hi] = [y - style.thick / 2, y + style.thick / 2];
      const quad = (a: LinePoint, b: LinePoint, reverse: boolean): void => {
        const pts: Vec3[] = [
          [a.x, a.y + lo, a.z],
          [a.x, a.y + hi, a.z],
          [b.x, b.y + hi, b.z],
          [b.x, b.y + lo, b.z],
        ];
        if (reverse) piece.quad(pts[3]!, pts[2]!, pts[1]!, pts[0]!, style.color);
        else piece.quad(pts[0]!, pts[1]!, pts[2]!, pts[3]!, style.color);
      };
      quad(p, q, false);
      quad(p, q, true);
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
