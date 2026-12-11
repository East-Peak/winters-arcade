import { BufferGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial } from 'three';
import { MeshBuilder, type Vec3 } from './meshBuilder';
import { addHorizonLandmarks } from './horizonLandmarks';
import { hash2, smoothstep } from './noise';
import { PALETTE } from './palette';
import { PACIFIC_HAZE } from './pescaderoLook';

/** Radius of the sky dome, metres: the backdrop and the clouds stand inside it. */
export const SKY_RADIUS = 900;

/** Mountain-town horizon rides at eye elevation; lowland courses retain their existing parallax. */
export const backdropBaseHeight = (cameraY: number, forest = false): number =>
  cameraY * (forest ? 1 : 0.7);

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

export type BackdropProfile = readonly [RidgeLayer, RidgeLayer, RidgeLayer];

/**
 * The two far countries, three overlapping ridges each: near, middle, far, the far one the tallest
 * and palest, as haze makes it. The valley: a long low hazy ridge to the west and flat to the east.
 * The hills: nearer, taller ridges on every side, gold-green in front, gray-green behind, pale
 * blue-gray at the back.
 */
export const BACKDROP_PROFILES: Readonly<Record<'valley' | 'hills', BackdropProfile>> = {
  valley: [
    { radius: 760, peak: 80, floor: 6, top: 0x7f9484 },
    { radius: 810, peak: 115, floor: 8, top: 0x93a39d },
    { radius: 860, peak: 150, floor: 10, top: 0xa7b6b2 },
  ],
  hills: [
    { radius: 700, peak: 140, floor: 95, top: 0x9a9a58 },
    { radius: 750, peak: 175, floor: 115, top: 0x7f9078 },
    { radius: 800, peak: 215, floor: 135, top: 0xa9b9bd },
  ],
};

/** The valley profile: what the camera sees looking down the flats. */
export const BACKDROP_LAYERS = BACKDROP_PROFILES.valley;

const COLUMNS = 32;
/** The ridges' feet sink this far below the camera, hidden in the haze. */
const FOOT = -50;

/** How much of the west a compass bearing (radians, 0 north, clockwise) faces: 1 due west, 0 due east. */
const westness = (bearing: number): number =>
  ((1 + Math.cos(bearing - (3 * Math.PI) / 2)) / 2) ** 1.5;

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

function lerpColor(a: number, b: number, t: number): number {
  const ch = (c: number, s: number): number => (c >> s) & 255;
  const at = (s: number): number => Math.round(lerp(ch(a, s), ch(b, s), t));
  return (at(16) << 16) | (at(8) << 8) | at(0);
}

/** Ridge layer `index` with the valley (blend 0) mixed into the hills (blend 1). */
export function layerAt(index: number, blend: number): RidgeLayer {
  const v = BACKDROP_PROFILES.valley[index] as RidgeLayer;
  const h = BACKDROP_PROFILES.hills[index] as RidgeLayer;
  return {
    radius: lerp(v.radius, h.radius, blend),
    peak: lerp(v.peak, h.peak, blend),
    floor: lerp(v.floor, h.floor, blend),
    top: lerpColor(v.top, h.top, blend),
  };
}

/** Height of ridge layer `layer` along compass `bearing`, metres: tall to the west, flat to the east (valley), or high all round (hills). */
export interface CoastalHorizon {
  readonly amount: number;
  readonly bearing: number;
}

const seaShare = (bearing: number, coast?: CoastalHorizon): number =>
  coast ? coast.amount * smoothstep(-0.2, 0.4, Math.cos(bearing - coast.bearing)) : 0;

export function ridgeHeight(
  layer: number,
  bearing: number,
  blend = 0,
  coast?: CoastalHorizon,
): number {
  const { peak, floor } = layerAt(layer, blend);
  const amp = floor + (peak - floor) * westness(bearing);
  const shape =
    0.55 +
    0.25 * Math.sin(5 * bearing + 1.3 + layer * 2) +
    0.2 * Math.sin(11 * bearing + layer * 2.1) +
    0.12 * Math.sin(17 * bearing + layer * 4.3);
  return lerp(Math.max(0, amp * shape), -8, seaShare(bearing, coast));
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
    elevation: 0.1 + hash2(i, 2, 61) * 0.22,
    width: 90 + hash2(i, 3, 61) * 70,
  }));
}

/** The crest of ridge layer `index` at a compass bearing: its profile with the jag of the column the bearing falls in. */
function crestAt(index: number, bearing: number, blend: number): number {
  const col = Math.round(((((bearing / (Math.PI * 2)) % 1) + 1) % 1) * COLUMNS) % COLUMNS;
  return ridgeHeight(index, bearing, blend) * (0.75 + 0.5 * hash2(col, index, 62));
}

function addRidge(b: MeshBuilder, index: number, blend: number, coast?: CoastalHorizon): void {
  const layer = layerAt(index, blend);
  const at = (col: number, y: number): Vec3 => {
    const angle = (col / COLUMNS) * Math.PI * 2;
    return [layer.radius * Math.sin(angle), y, -layer.radius * Math.cos(angle)];
  };
  // Each column's crest is the profile with a little jag of its own, so the line is not a sine.
  const crest = (col: number): number => {
    const angle = ((col % COLUMNS) / COLUMNS) * Math.PI * 2;
    return ridgeHeight(index, angle, blend) * (0.75 + 0.5 * hash2(col % COLUMNS, index, 62));
  };
  // Two bands to a column, each one color, so no diagonal of a gradient shows: foot to shoulder
  // fades toward the fog, shoulder to crest is the ridge's own color.
  const foot = lerpColor(PALETTE.fog, layer.top, 0.45);
  for (let col = 0; col < COLUMNS; col++) {
    const next = col + 1;
    const [c0, c1] = [crest(col), crest(next)];
    const shoulder = (c: number): number => FOOT + (c - FOOT) * 0.5;
    const sea = seaShare(((col + 0.5) / COLUMNS) * Math.PI * 2, coast);
    b.quad(
      at(col, FOOT),
      at(next, FOOT),
      at(next, shoulder(c1)),
      at(col, shoulder(c0)),
      lerpColor(foot, PACIFIC_HAZE, sea),
    );
    b.quad(
      at(col, shoulder(c0)),
      at(next, shoulder(c1)),
      at(next, c1),
      at(col, c0),
      lerpColor(layer.top, PACIFIC_HAZE, sea),
    );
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

/** Dense conifer silhouettes and shaded ridges share the existing single backdrop mesh. */
function addForestRidges(b: MeshBuilder): void {
  for (let layer = 2; layer >= 0; layer--) {
    const radius = 650 + layer * 65;
    const color = [0x254536, 0x3d5a4c, 0x60766b][layer]!;
    const at = (angle: number, y: number): Vec3 => [
      radius * Math.sin(angle),
      y,
      -radius * Math.cos(angle),
    ];
    const height = (angle: number) =>
      110 + layer * 25 + 35 * Math.sin(angle * 3 + layer) + 20 * Math.sin(angle * 7 + layer);
    for (let i = 0; i < 384; i++) {
      const a = (i / 384) * Math.PI * 2,
        c = ((i + 1) / 384) * Math.PI * 2;
      const y0 = height(a),
        y1 = height(c);
      b.quad(at(a, FOOT), at(c, FOOT), at(c, y1), at(a, y0), color);
      b.tri(
        at(a, y0 - 3),
        at(c, y1 - 3),
        at((a + c) / 2, (y0 + y1) / 2 + 8 + hash2(i, layer, 72) * 14),
        color,
      );
    }
  }
}

/** The geometry of the far country at `blend` (0 valley, 1 hills): the ridges, the horizon landmarks and the clouds. */
export function backdropGeometry(
  blend: number,
  coast?: CoastalHorizon,
  forest = false,
): BufferGeometry {
  const b = new MeshBuilder();
  if (forest) addForestRidges(b);
  else {
    addRidge(b, 2, blend, coast);
    addRidge(b, 1, blend, coast);
    addRidge(b, 0, blend, coast);
    if (!coast)
      addHorizonLandmarks(b, (bearing) => crestAt(0, bearing, blend), layerAt(0, blend).radius);
  }
  for (const cloud of cloudPlan()) addCloud(b, cloud);
  return b.build();
}

/**
 * The far country: two rings of low-poly ridges beyond the fog and flat clouds on the sky. One
 * unfogged mesh; the scene moves it with the camera as it does the sky dome, and swaps its
 * geometry (`backdropGeometry`) as the road passes from valley to hills.
 */
export function buildBackdrop(blend = 0): Group {
  const mesh = new Mesh(
    backdropGeometry(blend),
    new MeshBasicMaterial({ vertexColors: true, side: DoubleSide, fog: false }),
  );
  mesh.name = 'backdrop';
  mesh.renderOrder = -0.5;
  const group = new Group();
  group.name = 'backdrop';
  group.add(mesh);
  return group;
}
