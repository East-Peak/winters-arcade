import { Group, Mesh, MeshBasicMaterial, DoubleSide } from 'three';
import { MeshBuilder, type Vec3 } from './meshBuilder';
import { hash2 } from './noise';
import { PALETTE } from './palette';

/** Radius of the sky dome, metres: the backdrop and the clouds stand inside it. */
export const SKY_RADIUS = 900;

export interface RidgeLayer {
  /** Metres from the camera. */
  readonly radius: number;
  /** Tallest the layer gets, metres, in the west. */
  readonly peak: number;
  /** Lowest it gets, metres, in the east. */
  readonly floor: number;
  /** Color of the ridge line against the sky. */
  readonly top: number;
}

/** Near ridge then far: the far one is taller and paler, as haze makes it. */
export const BACKDROP_LAYERS: readonly [RidgeLayer, RidgeLayer] = [
  { radius: 780, peak: 100, floor: 8, top: 0x7a8c8a },
  { radius: 850, peak: 140, floor: 10, top: 0xa7b6b2 },
];

const COLUMNS = 96;
/** The ridges' feet sink this far below the camera, hidden in the haze. */
const FOOT = -50;

/** How much of the west a compass bearing (radians, 0 north, clockwise) faces: 1 due west, 0 due east. */
const westness = (bearing: number): number =>
  ((1 + Math.cos(bearing - (3 * Math.PI) / 2)) / 2) ** 1.5;

/** Height of ridge layer `layer` along compass `bearing`, metres: tall to the west, flat to the east. */
export function ridgeHeight(layer: number, bearing: number): number {
  const { peak, floor } = BACKDROP_LAYERS[layer] as RidgeLayer;
  const amp = floor + (peak - floor) * westness(bearing);
  const shape =
    0.55 +
    0.25 * Math.sin(5 * bearing + 1.3 + layer * 2) +
    0.2 * Math.sin(11 * bearing + layer * 2.1);
  return Math.max(0, amp * shape);
}

export interface CloudPlan {
  /** Compass bearing, radians. */
  readonly bearing: number;
  /** Angle above the horizon, radians. */
  readonly elevation: number;
  /** Metres across, at the sky's distance. */
  readonly width: number;
}

/** Eight clouds spread round the compass at different heights. */
export function cloudPlan(): CloudPlan[] {
  const count = 8;
  return Array.from({ length: count }, (_, i) => ({
    bearing: ((i + (hash2(i, 1, 61) - 0.5) * 0.4) / count) * Math.PI * 2,
    elevation: 0.2 + hash2(i, 2, 61) * 0.35,
    width: 90 + hash2(i, 3, 61) * 70,
  }));
}

const lerpColor = (a: number, b: number, t: number): number => {
  const ch = (c: number, s: number): number => (c >> s) & 255;
  const at = (s: number): number => Math.round(ch(a, s) + (ch(b, s) - ch(a, s)) * t);
  return (at(16) << 16) | (at(8) << 8) | at(0);
};

function addRidge(b: MeshBuilder, index: number): void {
  const layer = BACKDROP_LAYERS[index] as RidgeLayer;
  const at = (col: number, y: number): Vec3 => {
    const angle = (col / COLUMNS) * Math.PI * 2;
    return [layer.radius * Math.sin(angle), y, -layer.radius * Math.cos(angle)];
  };
  // Each column's crest is the profile with a little jag of its own, so the line is not a sine.
  const crest = (col: number): number => {
    const angle = ((col % COLUMNS) / COLUMNS) * Math.PI * 2;
    return ridgeHeight(index, angle) * (0.82 + 0.36 * hash2(col % COLUMNS, index, 62));
  };
  for (let col = 0; col < COLUMNS; col++) {
    const next = col + 1;
    const foot = PALETTE.fog;
    const topColor = layer.top;
    // The ridge fades into the fog colour at its foot, so it has no hard bottom edge.
    const mid = lerpColor(foot, topColor, 0.5);
    const base0 = at(col, FOOT);
    const base1 = at(next, FOOT);
    const top0 = at(col, crest(col));
    const top1 = at(next, crest(next));
    b.tri(base0, base1, top1, mid);
    b.tri(base0, top1, top0, topColor);
  }
}

function addCloud(b: MeshBuilder, plan: CloudPlan): void {
  const { bearing, elevation, width } = plan;
  const sinB = Math.sin(bearing);
  const cosB = Math.cos(bearing);
  const sinE = Math.sin(elevation);
  const cosE = Math.cos(elevation);
  const radius = SKY_RADIUS - 40;
  const centre: Vec3 = [radius * sinB * cosE, radius * sinE, -radius * cosB * cosE];
  const right: Vec3 = [cosB, 0, sinB];
  const up: Vec3 = [-sinB * sinE, cosE, cosB * sinE];
  const point = (du: number, dv: number): Vec3 => [
    centre[0] + right[0] * du + up[0] * dv,
    centre[1] + right[1] * du + up[1] * dv,
    centre[2] + right[2] * du + up[2] * dv,
  ];
  const lump = (du: number, dv: number, w: number): void => {
    const sides = 6;
    for (let i = 0; i < sides; i++) {
      const a0 = (i / sides) * Math.PI * 2;
      const a1 = ((i + 1) / sides) * Math.PI * 2;
      const rim = (a: number, k: number): Vec3 =>
        point(du + Math.cos(a) * w * k, dv + Math.sin(a) * w * 0.26 * k);
      const k0 = 0.85 + 0.3 * hash2(i, Math.round(w), 63);
      const k1 = 0.85 + 0.3 * hash2(i + 1 === sides ? 0 : i + 1, Math.round(w), 63);
      b.tri(point(du, dv), rim(a0, k0), rim(a1, k1), 0xfffaf0);
    }
  };
  lump(0, 0, width / 2);
  lump(width * 0.3, width * 0.04, width * 0.28);
}

/**
 * The far country: two rings of low-poly ridges beyond the fog (the far one taller and paler,
 * both tall to the west and flat to the east) and flat clouds on the sky. One unfogged mesh; the
 * scene moves it with the camera as it does the sky dome.
 */
export function buildBackdrop(): Group {
  const b = new MeshBuilder();
  addRidge(b, 1);
  addRidge(b, 0);
  for (const cloud of cloudPlan()) addCloud(b, cloud);
  const mesh = new Mesh(
    b.build(),
    new MeshBasicMaterial({ vertexColors: true, side: DoubleSide, fog: false }),
  );
  mesh.name = 'backdrop';
  mesh.renderOrder = -0.5;
  const group = new Group();
  group.name = 'backdrop';
  group.add(mesh);
  return group;
}
