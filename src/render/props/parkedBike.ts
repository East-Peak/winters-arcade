import { Color } from 'three';
import { BIKE } from '../riderRound';
import { PALETTE } from '../palette';
import type { Vec3 } from '../meshBuilder';
import { PropBuilder, slab, tube } from './propKit';
import { PROP } from './propPalette';

/** Complete parked bicycle, life size, front +x. Race-bike stations, inexpensive triangular tubes. */
export function parkedBike(b: PropBuilder, color: number = PROP.rust): void {
  const point = (p: readonly number[], z = 0): Vec3 => [-p[1]!, p[0]!, z];
  const rear = point(BIKE.rearAxle),
    front = point(BIKE.frontAxle);
  const bb = point(BIKE.bottomBracket),
    seat = point(BIKE.seatTubeTop);
  const head = point(BIKE.headTubeTop),
    crown = point(BIKE.forkCrown);
  const steel = PROP.steelDark;
  // Sixteen-sided tires, thin rims and four radial spokes: no unsupported hoops.
  for (const axle of [rear, front]) {
    for (let i = 0; i < 16; i++) {
      const a = (i * Math.PI) / 8,
        next = ((i + 1) * Math.PI) / 8;
      const rim = (angle: number): Vec3 => [
        axle[0] + Math.cos(angle) * (BIKE.wheelRadius - 0.012 * Math.cos(Math.PI / 16)),
        axle[1] + Math.sin(angle) * (BIKE.wheelRadius - 0.012 * Math.cos(Math.PI / 16)),
        0,
      ];
      tube(b, rim(a), rim(next), 0.024, PALETTE.tire);
      if (i % 4 === 0) tube(b, axle, rim(a), 0.004, PROP.galvanized);
    }
    tube(b, [axle[0], axle[1], -0.055], [axle[0], axle[1], 0.055], 0.022, steel);
  }
  for (const [a, c] of [
    [bb, seat],
    [seat, head],
    [point(BIKE.downTubeFront), bb],
    [head, crown],
  ] as const)
    tube(b, a, c, 0.018, color);
  for (const z of [-0.045, 0.045]) {
    const back: Vec3 = [rear[0], rear[1], z],
      fork: Vec3 = [front[0], front[1], z];
    tube(b, seat, back, 0.011, color);
    tube(b, bb, back, 0.011, color);
    tube(b, [crown[0], crown[1], z], fork, 0.013, steel);
  }
  const top = point(BIKE.saddleTop);
  tube(b, seat, top, 0.014, steel);
  // Broad rear and narrow forward nose; a thin, solid saddle on its post.
  const rearX = top[0] - 0.08,
    noseX = top[0] + 0.18;
  const outline = [
    [rearX, -0.065],
    [rearX + 0.09, -0.065],
    [noseX, -0.02],
    [noseX, 0.02],
    [rearX + 0.09, 0.065],
    [rearX, 0.065],
  ];
  for (let i = 0; i < outline.length; i++) {
    const a = outline[i]!,
      c = outline[(i + 1) % outline.length]!;
    b.tri([top[0], top[1], 0], [c[0]!, top[1], c[1]!], [a[0]!, top[1], a[1]!], PALETTE.bike);
    b.quad(
      [a[0]!, top[1], a[1]!],
      [a[0]!, top[1] - 0.025, a[1]!],
      [c[0]!, top[1] - 0.025, c[1]!],
      [c[0]!, top[1], c[1]!],
      PALETTE.bike,
    );
  }
  const bar = point(BIKE.barClamp);
  tube(b, head, bar, 0.015, steel);
  tube(b, [bar[0], bar[1], -0.2], [bar[0], bar[1], 0.2], 0.018, steel);
  for (const z of [-0.2, 0.2]) {
    const hook = [
      [0, 0],
      [0.105, -0.035],
      [0.09, -0.13],
      [-0.035, -0.145],
    ];
    for (let i = 1; i < hook.length; i++)
      tube(
        b,
        [bar[0] + hook[i - 1]![0]!, bar[1] + hook[i - 1]![1]!, z],
        [bar[0] + hook[i]![0]!, bar[1] + hook[i]![1]!, z],
        0.018,
        steel,
      );
  }
  // Solid chainring face, opposed cranks, pedal blocks and two chain runs to a rear cog.
  const drive = 0.075;
  for (const [center, r] of [
    [bb, 0.095],
    [rear, 0.035],
  ] as const) {
    const segments = r > 0.05 ? 5 : 4;
    for (let i = 0; i < segments; i++) {
      const p = (k: number): Vec3 => [
        center[0] + r * Math.cos((k * Math.PI * 2) / segments),
        center[1] + r * Math.sin((k * Math.PI * 2) / segments),
        drive,
      ];
      b.tri([center[0], center[1], drive], p(i), p(i + 1), PROP.galvanized);
      b.tri([center[0], center[1], drive], p(i + 1), p(i), PROP.galvanized);
    }
  }
  for (const s of [-1, 1]) {
    tube(b, [bb[0], bb[1] + s * 0.09, drive], [rear[0], rear[1] + s * 0.033, drive], 0.005, steel);
    const end: Vec3 = [bb[0] + s * 0.12, bb[1] - s * 0.12, s * drive];
    tube(b, [bb[0], bb[1], s * drive], end, 0.014, steel);
    slab(
      b,
      [end[0] - 0.045, end[1] - 0.012, end[2] - 0.035],
      [end[0] + 0.045, end[1] + 0.012, end[2] + 0.035],
      PALETTE.bike,
    );
  }
}

/** Center the complete bicycle in its reserved rack footprint, leaning inward onto a hoop. */
function rackBike(b: PropBuilder, x: number, z: number, yaw: number): void {
  const scratch = new PropBuilder();
  parkedBike(scratch, PROP.steelDark);
  const g = scratch.build();
  const pos = g.getAttribute('position');
  const col = g.getAttribute('color');
  const colour = new Color();
  const vertices: Vec3[] = Array.from({ length: pos.count }, (_, i) => [
    pos.getX(i),
    pos.getY(i),
    pos.getZ(i),
  ]);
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
      rackBike(b, 0, side * 0.5, 0);
    }
  });
}
