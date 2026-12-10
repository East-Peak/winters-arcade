import { Color } from 'three';
import { bikeHalves } from '../brokenBike';
import type { Vec3 } from '../meshBuilder';
import { PropBuilder, tube } from './propKit';
import { PROP } from './propPalette';

/** Join the two halves, then center the joined geometry and size it to a real 1.8 m bicycle. */
function wholeBike(b: PropBuilder, x: number, z: number, yaw: number): void {
  const scratch = new PropBuilder();
  const halves = bikeHalves(scratch, true);
  const g = scratch.build();
  const pos = g.getAttribute('position');
  const col = g.getAttribute('color');
  // The front half is on the -x side in the held halves' space.
  const frontBreak = halves.front.tube.reduce((m, p) => (p[0] > m[0] ? p : m));
  const rearBreak = halves.rear.tube.reduce((m, p) => (p[0] < m[0] ? p : m));
  const gap: Vec3 = [
    rearBreak[0] - frontBreak[0],
    rearBreak[1] - frontBreak[1],
    rearBreak[2] - frontBreak[2],
  ];
  const mid = (halves.front.hand[0] + halves.rear.hand[0]) / 2;
  const colour = new Color();
  const vertices: Vec3[] = [];
  for (let i = 0; i + 2 < pos.count; i += 3) {
    const front = pos.getX(i) < mid;
    for (let k = 0; k < 3; k++)
      vertices.push([
        pos.getX(i + k) + (front ? gap[0] : 0),
        pos.getY(i + k) + (front ? gap[1] : 0),
        pos.getZ(i + k) + (front ? gap[2] : 0),
      ]);
  }
  const lo = [0, 1, 2].map((axis) => Math.min(...vertices.map((p) => p[axis]!)));
  const hi = [0, 1, 2].map((axis) => Math.max(...vertices.map((p) => p[axis]!)));
  const scale = 1.8 / (hi[0]! - lo[0]!);
  const lean = z < 0 ? 0.12 : -0.12;
  const points = vertices.map((p): Vec3 => {
    const y = (p[1] - lo[1]!) * scale;
    const across = (p[2] - (lo[2]! + hi[2]!) / 2) * scale;
    return [
      (p[0] - (lo[0]! + hi[0]!) / 2) * scale,
      y * Math.cos(lean) - across * Math.sin(lean),
      y * Math.sin(lean) + across * Math.cos(lean),
    ];
  });
  const foot = Math.min(...points.map((p) => p[1]));
  b.at([x, 0, z], yaw, () => {
    for (let i = 0; i < points.length; i += 3) {
      const p = (k: number): Vec3 => [
        points[i + k]![0],
        points[i + k]![1] - foot,
        points[i + k]![2],
      ];
      colour.setRGB(col.getX(i), col.getY(i), col.getZ(i));
      b.tri(p(0), p(1), p(2), colour.getHex(), 1);
    }
  });
  g.dispose();
}

/** Two parallel bikes lean inward onto hoops under their frames, all within 2.0 × 1.8 m. */
export function bikeRack(b: PropBuilder, x = 0, z = 0): void {
  b.at([x, 0, z], 0, () => {
    for (const side of [-1, 1]) {
      const dz = side * 0.42;
      tube(b, [-0.35, 0, dz], [-0.35, 0.55, dz], 0.03, PROP.galvanized);
      tube(b, [-0.35, 0.55, dz], [0.35, 0.55, dz], 0.03, PROP.galvanized);
      tube(b, [0.35, 0.55, dz], [0.35, 0, dz], 0.03, PROP.galvanized);
      wholeBike(b, 0, side * 0.5, 0);
    }
  });
}
