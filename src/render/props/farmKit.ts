import type { BufferGeometry } from 'three';
import { Lump, type V3 } from '../lump';
import { blob, rbox, stick, wheel as kitWheel, TIRE, type WheelSpec } from '../vehicleKit';
import { buildFigure, type FigureSpec, lookOf, POSES } from '../personBody';
import { PROP } from './propPalette';

/*
 * The farm machines at the road, built with the vehicle kit (rounded boxes, lofted tires with tread, rods)
 * in life metres, to be stood at the riders' scale. Each is modelled along x (front +x, sides on z) the way
 * the vehicle kit builds, then turned to face +z like every other prop. Each has a near model and a cheap
 * far one (fewer sides, no tread blocks, stakes or small parts).
 */

const GREEN = PROP.tractorGreen;
const RED = PROP.wagonRed;
const DARK = PROP.steelDark;

/** The lump's geometry turned so the vehicle's front (+x) is the prop's +z. */
export function facingZ(lump: Lump): { build(): BufferGeometry } {
  return {
    build: () => {
      const g = lump.build();
      g.rotateY(-Math.PI / 2);
      g.computeBoundingSphere();
      return g;
    },
  };
}

/** A wheel: the kit's lofted tire and rim near; far, a plain dark drum (a rod as thick as the tire is tall). */
function vehicleWheel(lump: Lump, spec: WheelSpec, near: boolean): void {
  if (near) {
    kitWheel(lump, spec);
    return;
  }
  const half = (spec.w / 2) * Math.sign(spec.z || 1);
  stick(lump, [spec.x, spec.y, spec.z - half], [spec.x, spec.y, spec.z + half], spec.r, TIRE, 6);
}

/**
 * A tire with big, blunt tread blocks around its crown: twelve short fat lugs across the tire's width, each
 * standing 4.5 cm proud of the rubber, the near rear tire of a tractor.
 */
function lugs(lump: Lump, x: number, y: number, z: number, r: number, w: number): void {
  const n = 12;
  for (let i = 0; i < n; i++) {
    const a = ((i + 0.5) / n) * Math.PI * 2;
    // A lug lies across the tire (along z), its middle on the crown, a little off-centre in turn (a chevron).
    const shift = i % 2 === 0 ? 0.04 : -0.04;
    const c: V3 = [x + Math.cos(a) * (r - 0.005), y + Math.sin(a) * (r - 0.005), z + shift];
    stick(lump, [c[0], c[1], c[2] - w * 0.38], [c[0], c[1], c[2] + w * 0.38], 0.05, TIRE, 4);
  }
}

/**
 * A mudguard over a big tire: a curved sheet following the tire's top from the back round to the front,
 * wider than the tire and standing 10 cm off it, with a turned-down lip each side; both faces drawn.
 */
function mudguard(
  lump: Lump,
  x: number,
  y: number,
  z: number,
  r: number,
  w: number,
  near: boolean,
): void {
  const segs = near ? 10 : 5;
  const R = r + 0.1;
  const half = w / 2 + 0.1;
  const [a0, a1] = [(170 * Math.PI) / 180, (5 * Math.PI) / 180];
  const at = (k: number, radius: number, dz: number): V3 => {
    const a = a0 + ((a1 - a0) * k) / segs;
    return [x + Math.cos(a) * radius, y + Math.sin(a) * radius, z + dz];
  };
  for (let k = 0; k < segs; k++) {
    const am = a0 + ((a1 - a0) * (k + 0.5)) / segs;
    const radial: V3 = [Math.cos(am), Math.sin(am), 0];
    const top = [
      [at(k, R, -half), at(k, R, half)],
      [at(k + 1, R, -half), at(k + 1, R, half)],
    ];
    lump.patch(top, () => GREEN, radial);
    lump.patch(top, () => tintDown(GREEN), [-radial[0], -radial[1], 0]);
    if (!near) continue;
    for (const side of [-1, 1] as const) {
      const lip = [
        [at(k, R, side * half), at(k, R - 0.13, side * half)],
        [at(k + 1, R, side * half), at(k + 1, R - 0.13, side * half)],
      ];
      lump.patch(lip, () => GREEN, [0, 0, side]);
      lump.patch(lip, () => tintDown(GREEN), [0, 0, -side]);
    }
  }
}

/** A color a little darker (the underside of a sheet). */
const tintDown = (c: number): number =>
  (Math.floor(((c >> 16) & 255) * 0.7) << 16) |
  (Math.floor(((c >> 8) & 255) * 0.7) << 8) |
  Math.floor((c & 255) * 0.7);

function tractor(lump: Lump, near: boolean): void {
  const sides = near ? 8 : 6;
  for (const s of [-1, 1] as const) {
    // Big rear tires with tread blocks, small front tires.
    vehicleWheel(lump, { x: -0.55, y: 0.75, z: s * 0.88, r: 0.75, w: 0.4 }, near);
    if (near) lugs(lump, -0.55, 0.75, s * 0.88, 0.75, 0.4);
    vehicleWheel(lump, { x: 1.25, y: 0.42, z: s * 0.58, r: 0.42, w: 0.22 }, near);
    // The rear fender over each big tire.
    mudguard(lump, -0.55, 0.75, s * 0.88, 0.75, 0.4, near);
  }
  // Chassis and hood, a grille at the front.
  rbox(lump, [0.2, 0.62, 0], [1.1, 0.14, 0.3], DARK, { sides, lite: !near });
  rbox(lump, [0.95, 1.0, 0], [0.62, 0.34, 0.32], GREEN, { sides, bevel: 0.08 });
  if (near) rbox(lump, [1.58, 0.98, 0], [0.04, 0.26, 0.26], DARK, { sides: 6, lite: true });
  // The deck behind the hood, a raised seat on a pedestal with its back, the footplate.
  rbox(lump, [-0.45, 1.0, 0], [0.55, 0.14, 0.5], GREEN, { sides, lite: !near });
  rbox(lump, [-0.5, 1.5, 0], [0.22, 0.06, 0.22], PROP.tireBlack, { sides: 6, lite: true });
  if (near) {
    stick(lump, [-0.5, 1.14, 0], [-0.5, 1.46, 0], 0.05, DARK, 5);
    rbox(lump, [-0.74, 1.76, 0], [0.04, 0.26, 0.21], PROP.tireBlack, { sides: 6, lite: true });
    // Steering column and wheel, a front step, two headlights and a grille of slats, a fuel tank.
    stick(lump, [0.25, 1.1, 0], [0.05, 1.72, 0], 0.035, DARK, 5);
    blob(lump, [0.03, 1.77, 0], [0.19, 0.03, 0.19], PROP.tireBlack, 10, 2);
    for (const s of [-1, 1] as const) {
      blob(lump, [1.62, 1.08, s * 0.2], [0.05, 0.07, 0.07], 0xf5efc8, 6, 2);
      rbox(lump, [0.2, 0.78, s * 0.42], [0.35, 0.03, 0.12], DARK, { sides: 4, lite: true });
    }
    for (const z of [-0.12, 0, 0.12])
      stick(lump, [1.6, 0.78, z], [1.6, 1.12, z], 0.018, 0x2a2b2e, 4);
    rbox(lump, [0.35, 1.38, 0], [0.4, 0.1, 0.2], tintDown(GREEN), { sides: 6, lite: true });
  }
  if (!near) {
    // Keep the driver's held support at the far LOD too.
    stick(lump, [0.25, 1.1, 0], [0.05, 1.72, 0], 0.035, DARK, 4);
    blob(lump, [0.03, 1.77, 0], [0.19, 0.03, 0.19], PROP.tireBlack, 6, 2);
  }
  // Exhaust stack up from the hood, with a cap.
  stick(lump, [1.1, 1.3, 0.16], [1.1, 2.15, 0.16], 0.05, DARK, near ? 6 : 4);
  if (near) blob(lump, [1.1, 2.19, 0.16], [0.08, 0.03, 0.08], DARK, 6, 2);
}

function wagon(lump: Lump, near: boolean): void {
  const sides = near ? 8 : 6;
  // Drawbar to the tractor, a bed, and four wheels.
  stick(lump, [-1.1, 0.55, 0], [-2.1, 0.55, 0], 0.06, DARK, 5);
  rbox(lump, [-3.4, 0.8, 0], [1.35, 0.07, 0.72], PROP.postWeathered, { sides, lite: !near });
  for (const s of [-1, 1] as const) {
    for (const x of [-2.5, -4.3])
      vehicleWheel(lump, { x, y: 0.4, z: s * 0.82, r: 0.4, w: 0.16 }, near);
    // Stake sides: a rail down each side, and posts (near).
    rbox(lump, [-3.4, 1.12, s * 0.72], [1.35, 0.14, 0.03], RED, { sides: 4, lite: true });
    if (near) {
      rbox(lump, [-3.4, 1.4, s * 0.72], [1.35, 0.03, 0.03], RED, { sides: 4, lite: true });
      for (const x of [-4.6, -3.4, -2.2])
        stick(lump, [x, 0.87, s * 0.72], [x, 1.5, s * 0.72], 0.035, RED, 4);
    }
  }
  // The end boards.
  for (const x of [-4.73, -2.07])
    rbox(lump, [x, 1.12, 0], [0.03, 0.14, 0.72], RED, { sides: 4, lite: true });
  // The load: a heap of crated fruit and loose almonds.
  blob(lump, [-3.4, 1.15, 0], [1.2, 0.34, 0.62], 0xc9a15f, near ? 10 : 8, near ? 3 : 2);
  if (near) {
    for (const [x, z] of [
      [-2.8, 0.25],
      [-3.7, -0.2],
    ] as const)
      rbox(lump, [x, 1.5, z], [0.3, 0.12, 0.25], PROP.wagonRed, { sides: 6, lite: true });
  }
}

/** A steel disc, a flat lens standing on edge on a gang's axle, its plane turned `angle` off the line of travel. */
function disc(lump: Lump, x: number, z: number, r: number, angle: number, near: boolean): void {
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  // The disc's own axes in (x, y, z): across it and up it; its thickness runs along the axle (lateral).
  const ring = (t: number, k: number, color: number) => ({
    c: [x + s * t, r, z + c * t] as V3,
    u: [c * r * k, 0, -s * r * k] as V3,
    v: [0, r * k, 0] as V3,
    color,
  });
  lump.loft(
    [
      ring(-0.02, 0, 0x8d949b),
      ring(-0.012, 1, 0x8d949b),
      ring(0.012, 1, 0xa7aeb5),
      ring(0.02, 0, 0xa7aeb5),
    ],
    near ? 9 : 6,
  );
}

/** A disc harrow: a frame of beams behind a hitch, and two angled gangs of steel discs, 2.6 m wide. */
function discHarrow(lump: Lump, near: boolean): void {
  // The hitch to the tractor and the frame.
  stick(lump, [-1.1, 0.55, 0], [-2.0, 0.6, 0], 0.07, DARK, 5);
  stick(lump, [-2.0, 0.6, 0], [-2.6, 0.62, 0.9], 0.055, DARK, 5);
  stick(lump, [-2.0, 0.6, 0], [-2.6, 0.62, -0.9], 0.055, DARK, 5);
  for (const x of [-2.6, -3.5])
    stick(lump, [x, 0.62, -1.3], [x, 0.62, 1.3], 0.06, tintDown(RED), 5);
  for (const z of [-1.2, 1.2])
    stick(lump, [-2.6, 0.62, z], [-3.5, 0.62, z], 0.05, tintDown(RED), 4);
  // Two gangs per side, each an axle with its discs, set at an angle (a V).
  const gangs: [number, number, number][] = [
    [-2.6, 1, 0.38],
    [-2.6, -1, -0.38],
    [-3.5, 1, -0.38],
    [-3.5, -1, 0.38],
  ];
  const n = near ? 4 : 2;
  for (const [x, side, angle] of gangs) {
    const z0 = side * 0.2;
    stick(lump, [x, 0.34, z0], [x, 0.34, z0 + side * 1.1], 0.04, DARK, 4);
    for (let k = 0; k < n; k++) {
      const z = z0 + side * ((k + 0.5) * (1.1 / n));
      disc(lump, x, z, near ? 0.34 : 0.36, angle, near);
    }
  }
  // The red frame's top bar and its drawbar mount read as the implement, not as slashes.
  if (near) rbox(lump, [-3.05, 0.78, 0], [0.5, 0.05, 0.9], RED, { sides: 4, lite: true });
}

/** An orchard tractor towing a stake-sided wagon with a load: 6 m end to end in life metres. */
export function tractorWagonLump(near = true): { build(): BufferGeometry } {
  const lump = new Lump();
  tractor(lump, near);
  wagon(lump, near);
  return facingZ(lump);
}

/** The same tractor towing a disc harrow (the one working a field). */
export function tractorDiscLump(near = true): { build(): BufferGeometry } {
  const lump = new Lump();
  tractor(lump, near);
  discHarrow(lump, near);
  return facingZ(lump);
}

/** Where the seat is, and the footplate under it, in the tractor's own life metres (forward is +x). */
export const TRACTOR_SEAT = { x: -0.5, footY: 1.14 } as const;

let driverCache: { near: BufferGeometry; far: BufferGeometry } | null = null;

/**
 * The tractor's driver, built from the riders' own body (personBody): seated, knees bent, his feet on the
 * footplate and both hands on the steering wheel, in a cap. Feet at y = 0, facing -z like every person
 * (the placement turns him round). In life metres (stand him at the rider scale).
 */
export function tractorDriverFigure(far = false) {
  const spec: FigureSpec = {
    ...POSES.standing,
    pitch: -0.25,
    drop: 0.47,
    feet: [
      { x: -0.14, z: -0.3, turn: 0.1 },
      { x: 0.14, z: -0.3, turn: -0.1 },
    ],
    arms: [
      { abs: [-0.19, 0.63, -0.53], hint: [-0.5, -0.4, 0.2] },
      { abs: [0.19, 0.63, -0.53], hint: [0.5, -0.4, 0.2] },
    ],
  };
  const look = { ...lookOf(1), long: true, trousers: PROP.jeans, build: 1, height: 1 };
  // His fists on the wheel's rim, palms down.
  return buildFigure(spec, look, {
    far,
    seatHeight: 1.56 - TRACTOR_SEAT.footY,
    extras: { grip: { hand: 'fist', palm: [0, -1, 0] } },
  });
}

export function tractorDriver(far = false): BufferGeometry {
  driverCache ??= { near: tractorDriverFigure().geometry, far: tractorDriverFigure(true).geometry };
  return far ? driverCache.far : driverCache.near;
}

const BLUE = PROP.truckBlue;
const CHROME = PROP.galvanized;

/** A hauling truck: a blue cab with a long hood and stacks, and two open trailers of red tomatoes. */
export function haulingTruckLump(near = true): { build(): BufferGeometry } {
  const lump = new Lump();
  const sides = near ? 8 : 6;
  // Frame, the cab (high, square) with a windshield and a hood in front.
  rbox(lump, [0, 0.62, 0], [2.6, 0.12, 0.45], DARK, { sides, lite: !near });
  rbox(lump, [-0.2, 1.5, 0], [0.7, 0.8, 0.52], BLUE, { sides, bevel: 0.1 });
  rbox(lump, [1.15, 1.1, 0], [0.7, 0.45, 0.46], BLUE, { sides, bevel: 0.1 });
  // Flat panes on the cab faces, present at both LODs; bounded by blue pillars.
  lump.patch(
    [
      [
        [0.505, 1.58, -0.35],
        [0.505, 1.58, 0.35],
      ],
      [
        [0.505, 2.08, -0.35],
        [0.505, 2.08, 0.35],
      ],
    ],
    () => PROP.glass,
    [1, 0, 0],
  );
  for (const side of [-1, 1]) {
    lump.patch(
      [
        [
          [-0.5, 1.58, side * 0.525],
          [0.25, 1.58, side * 0.525],
        ],
        [
          [-0.5, 2.04, side * 0.525],
          [0.25, 2.04, side * 0.525],
        ],
      ],
      () => PROP.glass,
      [0, 0, side],
    );
    if (near) stick(lump, [-0.45, 1.0, side * 0.62], [-0.45, 2.3, side * 0.62], 0.05, CHROME, 5);
  }
  // Wheels: a steering axle and a drive tandem on the tractor; a bogie under each trailer.
  const axles: [number, number][] = [
    [1.4, 0.5],
    [-0.9, 0.5],
    [-1.8, 0.5],
    [-6.0, 0.5],
    [-7.0, 0.5],
    [-11.2, 0.5],
    [-12.2, 0.5],
  ];
  for (const [x, r] of axles)
    for (const s of [-1, 1] as const) vehicleWheel(lump, { x, y: r, z: s * 0.9, r, w: 0.28 }, near);
  // Two trailers, each a tapered galvanized tub with a heaped red load, on a frame.
  for (const front of [-2.6, -8.0]) {
    const mid = front - 2.4;
    rbox(lump, [mid, 0.8, 0], [2.6, 0.1, 0.4], DARK, { sides: 4, lite: true });
    // Separate low floor and four upright walls leave a real opening above the load.
    const box = (center: V3, half: V3): void => {
      for (let axis = 0; axis < 3; axis++)
        for (const side of [-1, 1]) {
          const a = (axis + 1) % 3,
            b = (axis + 2) % 3;
          const normal: V3 = [0, 0, 0];
          normal[axis] = side;
          const face = [-1, 1].map((u) =>
            [-1, 1].map((v) => {
              const p: V3 = [...center];
              p[axis] = center[axis]! + side * half[axis]!;
              p[a] = center[a]! + u * half[a]!;
              p[b] = center[b]! + v * half[b]!;
              return p;
            }),
          );
          lump.patch(face, () => CHROME, normal);
        }
    };
    box([mid, 1.1, 0], [2.4, 0.17, 0.78]);
    for (const side of [-1, 1]) {
      box([mid, 1.58, side * 0.75], [2.4, 0.38, 0.03]);
      box([mid + side * 2.37, 1.58, 0], [0.03, 0.38, 0.72]);
    }
    // Valleys sit inside the tub; irregular crowns rise above its rim to read from the road.
    const rows = near ? 7 : 5,
      cols = near ? 5 : 3;
    const pile = Array.from({ length: rows }, (_, i) =>
      Array.from({ length: cols }, (_, j): V3 => [
        mid - 2.3 + (4.6 * i) / (rows - 1),
        1.85 + 0.25 * Math.sin(i * 2.7 + j * 1.9) ** 2,
        -0.7 + (1.4 * j) / (cols - 1),
      ]),
    );
    lump.patch(
      pile,
      (i, j) => ((i + j) % 3 === 0 ? tintDown(PROP.wagonRed) : PROP.wagonRed),
      [0, 1, 0],
    );
    if (near)
      for (let i = 0; i < 6; i++)
        blob(
          lump,
          [mid - 1.85 + i * 0.72, 2.03, Math.sin(i * 2.4) * 0.4],
          [0.23, 0.1, 0.2],
          PROP.wagonRed,
          5,
          2,
        );
  }
  // Hitch between the trailers.
  stick(lump, [-2.6, 0.9, 0], [-5.2, 0.9, 0], 0.07, DARK, 4);
  return facingZ(lump);
}

/** A concrete irrigation standpipe on a pad, with a hand wheel and an outlet: 0.85 m tall in life metres. */
export function standpipeLump(near = true): { build(): BufferGeometry } {
  const lump = new Lump();
  const sides = near ? 10 : 6;
  rbox(lump, [0, 0.04, 0], [0.4, 0.04, 0.4], PROP.concreteDark, { sides: 4, lite: !near });
  lump.loft(
    [
      { c: [0, 0.08, 0], u: [0, 0, 0], v: [0, 0, 0], color: PROP.concrete },
      { c: [0, 0.08, 0], u: [0.2, 0, 0], v: [0, 0, 0.2], color: PROP.concrete },
      { c: [0, 0.75, 0], u: [0.15, 0, 0], v: [0, 0, 0.15], color: PROP.concrete },
      { c: [0, 0.8, 0], u: [0.17, 0, 0], v: [0, 0, 0.17], color: PROP.concreteDark },
      { c: [0, 0.8, 0], u: [0, 0, 0], v: [0, 0, 0], color: PROP.concreteDark },
    ],
    sides,
  );
  // The valve's stem and a hand wheel, and the outlet pipe to the side.
  stick(lump, [0, 0.8, 0], [0, 0.95, 0], 0.025, PROP.rust, 5);
  blob(lump, [0, 0.97, 0], [0.12, 0.02, 0.12], PROP.rust, near ? 8 : 6, 2);
  stick(lump, [0.12, 0.35, 0], [0.4, 0.35, 0], 0.045, DARK, near ? 6 : 4);
  return facingZ(lump);
}
