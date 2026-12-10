import { roadStations } from './widthPlacement';
import { roadWidthAt } from '../track/roadWidth';
import { toWorld } from '../track/query';
import type { Track } from '../track/types';
import type { StreetBox } from './urbanPlan';
type Point = readonly [number, number];
interface Cell {
  points: Point[];
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}
const ribbons = new WeakMap<Track, Cell[]>();
function ribbon(track: Track): Cell[] {
  const cached = ribbons.get(track);
  if (cached) return cached;
  const cells: Cell[] = [];
  const at = (s: number): Point[] => {
    const w = roadWidthAt(track, s);
    return [w.left, w.right].map((d) => {
      const p = toWorld(track, s, d);
      return [p.x, p.z];
    });
  };
  const stations = roadStations(track);
  for (let i = 0; i < stations.length - 1; i++) {
    const s = stations[i]!,
      end = stations[i + 1]!;
    const [a, b] = at(s),
      [d, c] = at(end);
    // Same two triangles as MeshBuilder.quad; a narrowing may make a concave quad.
    for (const points of [
      [a!, b!, c!],
      [a!, c!, d!],
    ])
      cells.push({
        points,
        minX: Math.min(...points.map((p) => p[0])),
        maxX: Math.max(...points.map((p) => p[0])),
        minZ: Math.min(...points.map((p) => p[1])),
        maxZ: Math.max(...points.map((p) => p[1])),
      });
  }
  ribbons.set(track, cells);
  return cells;
}
function overlap(a: Point[], b: Point[]): boolean {
  for (const polygon of [a, b])
    for (let i = 0; i < polygon.length; i++) {
      const p = polygon[i]!,
        q = polygon[(i + 1) % polygon.length]!;
      const x = p[1] - q[1],
        z = q[0] - p[0];
      const project = (points: Point[]) => points.map((v) => v[0] * x + v[1] * z);
      const u = project(a),
        v = project(b);
      if (Math.max(...u) < Math.min(...v) || Math.max(...v) < Math.min(...u)) return false;
    }
  return true;
}
/** Full oriented box against the actual asymmetric asphalt triangles, including returning legs. */
export function roadRibbonClear(track: Track, p: StreetBox, margin: number): boolean {
  const c = Math.cos(p.yaw),
    sn = Math.sin(p.yaw),
    hx = p.hx + margin,
    hz = p.hz + margin;
  const box: Point[] = [
    [-hx, -hz],
    [hx, -hz],
    [hx, hz],
    [-hx, hz],
  ].map(([x, z]) => [p.x + x! * c + z! * sn, p.z - x! * sn + z! * c]);
  const rx = Math.abs(c) * hx + Math.abs(sn) * hz,
    rz = Math.abs(sn) * hx + Math.abs(c) * hz;
  return ribbon(track).every(
    (cell) =>
      cell.minX > p.x + rx ||
      cell.maxX < p.x - rx ||
      cell.minZ > p.z + rz ||
      cell.maxZ < p.z - rz ||
      !overlap(cell.points, box),
  );
}
