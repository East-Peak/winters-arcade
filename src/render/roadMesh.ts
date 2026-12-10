import { edgeAt, paintAt, setbackAt, narrowingCues, roadStations } from './widthPlacement';
import { surfaceColor, dressRoad } from './dressingRoad';
import { hasCenterlineRule } from '../game/courseRules';
import { frontageAt } from './frontageLook';
import { realAt } from './frontagePlan';
import { sidewalkOuter } from './urbanPlan';
import { urbanStyle, registeredLook } from './defaultLook';
import { PROP } from './props/propPalette';
import { Group, Mesh, MeshBasicMaterial, MeshLambertMaterial } from 'three';
import { pieces } from '../track/course';
import { toWorld } from '../track/query';
import { type Track } from '../track/types';
import { MeshBuilder, type Vec3 } from './meshBuilder';
import { padArms } from './padPaint';
import { primeLine } from './primePaint';
import { PALETTE } from './palette';
import { sceneryFor } from './sceneryRecipes';
import { shoulderAt, type SceneryTable } from './sceneryZones';
import { vertexLit } from './vertexLit';

export const HALF_WIDTH = 3.5;
export const SHOULDER_DROP = 0.9;
/** How far above the road the paint lies, metres. */
export const PAINT_LIFT = 0.04;
/**
 * The paint is also pulled toward the camera, so a grazing view of a far road never lets the tarmac
 * win over it. Anything solid that lies on the road (the podium's carpet) takes the same offset.
 */
export const PAINT_OFFSET = { factor: -2, units: -2 } as const;

function point(track: Track, s: number, lateral: number, lift = 0): Vec3 {
  const p = toWorld(track, s, lateral);
  return [p.x, p.y + lift, p.z];
}

/** A painted strip between two lateral offsets over one track step. */
function strip(
  b: MeshBuilder,
  track: Track,
  s0: number,
  s1: number,
  d0: number,
  d1: number,
  color: number,
): void {
  b.quad(
    point(
      track,
      s0,
      track.widthProfile && Math.abs(d0) > 3 ? setbackAt(track, s0, d0) : paintAt(track, s0, d0),
      PAINT_LIFT,
    ),
    point(
      track,
      s0,
      track.widthProfile && Math.abs(d1) > 3 ? setbackAt(track, s0, d1) : paintAt(track, s0, d1),
      PAINT_LIFT,
    ),
    point(
      track,
      s1,
      track.widthProfile && Math.abs(d1) > 3 ? setbackAt(track, s1, d1) : paintAt(track, s1, d1),
      PAINT_LIFT,
    ),
    point(
      track,
      s1,
      track.widthProfile && Math.abs(d0) > 3 ? setbackAt(track, s1, d0) : paintAt(track, s1, d0),
      PAINT_LIFT,
    ),
    color,
  );
}

/**
 * The surprise prime's line, painted when its bell has rung: the same band a set prime has, as its
 * own mesh (the road's meshes are built once; this one comes and goes with the bell).
 */
export function buildPrimeBand(track: Track, at: number): Mesh {
  const b = new MeshBuilder();
  const [p, q, r, s] = primeLine({ at }).map((c) =>
    point(track, c.s, paintAt(track, c.s, c.d), PAINT_LIFT),
  );
  b.quad(p as Vec3, q as Vec3, r as Vec3, s as Vec3, PALETTE.primePaint);
  const mesh = new Mesh(
    b.build(),
    new MeshBasicMaterial({
      vertexColors: true,
      polygonOffset: true,
      polygonOffsetFactor: PAINT_OFFSET.factor,
      polygonOffsetUnits: PAINT_OFFSET.units,
    }),
  );
  mesh.name = 'surprise-prime-line';
  return mesh;
}

/**
 * Where the hand-up reaches a rider: a stretch of road, from `lateral` out to the right edge
 * of the tarmac. (The rule has no outer limit: a rider on the dirt is nearer the soigneurs.)
 */
export interface CatchWindow {
  readonly from: number;
  readonly to: number;
  readonly lateral: number;
}

/** The white edge line sits between these offsets; the tint stops short of it and resumes beyond. */
const EDGE_LINE = [3.16, 3.3] as const;

/**
 * The road: banded asphalt (the bands are the speed cue), a double yellow centerline —
 * the line the whole game is about — white edge lines, and shoulders, colored and cut by zone, that fall
 * away to meet the terrain.
 */
/** Metres of road to a chunk: each chunk is its own mesh, so the renderer can leave out far ones. */
export const ROAD_CHUNK = 240;

export function buildRoad(
  track: Track,
  catchWindows: readonly CatchWindow[],
  gaps: readonly { side: -1 | 1; from: number; to: number }[] = [],
): Group {
  const asphalts = new Map<number, MeshBuilder>();
  const paints = new Map<number, MeshBuilder>();
  const cuePaints = new Map<number, MeshBuilder>();
  const chunk = (builders: Map<number, MeshBuilder>, s: number): MeshBuilder => {
    const key = Math.floor(s / ROAD_CHUNK);
    let builder = builders.get(key);
    if (!builder) {
      builder = new MeshBuilder();
      builders.set(key, builder);
    }
    return builder;
  };
  const { step } = track;
  const zones = sceneryFor(track.course);
  const urban = urbanStyle(track.course) !== undefined;
  const frontage = registeredLook(track.course.id)?.frontage;
  const widths = new Map<string, number>();
  const sidewalk = (s: number, side: number): number => {
    const key = `${s}|${side}`;
    let width = widths.get(key);
    if (width === undefined) {
      width = sidewalkOuter(track, s, side);
      widths.set(key, width);
    }
    return width;
  };

  const stations = roadStations(track);
  for (let i = 0; i < stations.length - 1; i++) {
    const s0 = stations[i]!,
      s1 = stations[i + 1]!;
    const asphalt = chunk(asphalts, s0);
    const paint = chunk(paints, s0);
    const band = Math.round(s0 / step) % 2 === 0 ? PALETTE.asphalt : PALETTE.asphaltAlt;
    const l0 = point(track, s0, -edgeAt(track, s0, -1));
    const r0 = point(track, s0, edgeAt(track, s0, 1));
    const l1 = point(track, s1, -edgeAt(track, s1, -1));
    const r1 = point(track, s1, edgeAt(track, s1, 1));
    const left = surfaceColor(track.course.id, s0, -1) ?? band;
    const right = surfaceColor(track.course.id, s0, 1) ?? band;
    if (left === right) asphalt.quad(l0, r0, r1, l1, left);
    else {
      const c0 = point(track, s0, 0),
        c1 = point(track, s1, 0);
      asphalt.quad(l0, c0, c1, l1, left);
      asphalt.quad(c0, r0, r1, c1, right);
    }
    dressRoad(paint, track, s0, s1);

    // The shoulder's color and reach come from the zone; the tarmac beside it never changes.
    const shoulder = shoulderAt(zones, s0);
    for (const side of [-1, 1] as const) {
      const in0 = side < 0 ? l0 : r0;
      const in1 = side < 0 ? l1 : r1;
      if (urban) {
        const curb0 = point(track, s0, side * edgeAt(track, s0, side), 0.15);
        const curb1 = point(track, s1, side * edgeAt(track, s1, side), 0.15);
        const w0 = sidewalk(s0, side),
          w1 = sidewalk(s1, side);
        const out0 = point(track, s0, side * w0, 0.15);
        const out1 = point(track, s1, side * w1, 0.15);
        const cls = frontage && frontageAt(frontage, realAt(track, s0), side);
        if ((cls === 'residential' || cls === 'school/park/green') && Math.min(w0, w1) > 7.6) {
          const a = point(track, s0, setbackAt(track, s0, side * 5.3), 0.152),
            b = point(track, s0, setbackAt(track, s0, side * 7.6), 0.152);
          const c = point(track, s1, setbackAt(track, s1, side * 5.3), 0.152),
            d = point(track, s1, setbackAt(track, s1, side * 7.6), 0.152);
          if (side < 0) asphalt.quad(b, a, c, d, 0x789650);
          else asphalt.quad(a, b, d, c, 0x789650);
        }
        const foot0 = point(track, s0, side * w0, -0.6);
        const foot1 = point(track, s1, side * w1, -0.6);
        if (side < 0) {
          asphalt.quad(in1, curb1, curb0, in0, PROP.concreteDark);
          asphalt.quad(out0, curb0, curb1, out1, PROP.concrete);
          asphalt.quad(foot0, out0, out1, foot1, PROP.concreteDark);
        } else {
          asphalt.quad(in0, curb0, curb1, in1, PROP.concreteDark);
          asphalt.quad(curb0, out0, out1, curb1, PROP.concrete);
          asphalt.quad(foot1, out1, out0, foot0, PROP.concreteDark);
        }
      } else {
        const out0 = point(track, s0, setbackAt(track, s0, side * shoulder.out), -SHOULDER_DROP);
        const out1 = point(track, s1, setbackAt(track, s1, side * shoulder.out), -SHOULDER_DROP);
        if (side < 0) asphalt.quad(out0, in0, in1, out1, shoulder.color);
        else asphalt.quad(in0, out0, out1, in1, shoulder.color);
      }
    }

    if (hasCenterlineRule(track.course)) {
      strip(paint, track, s0, s1, -0.22, -0.08, PALETTE.yellowLine);
      strip(paint, track, s0, s1, 0.08, 0.22, PALETTE.yellowLine);
    }
    // A road that joins this one leaves its edge line broken across its mouth.
    const broken = (side: -1 | 1): boolean =>
      gaps.some((g) => g.side === side && s1 > g.from && s0 < g.to);
    if (!broken(-1)) strip(paint, track, s0, s1, -EDGE_LINE[1], -EDGE_LINE[0], PALETTE.edgeLine);
    if (!broken(1)) strip(paint, track, s0, s1, EDGE_LINE[0], EDGE_LINE[1], PALETTE.edgeLine);
  }

  // Each feed zone's catch window, tinted onto the tarmac so you can see where to ride.
  for (const catchWindow of catchWindows) {
    for (let s0 = catchWindow.from; s0 < catchWindow.to; s0 += step) {
      const s1 = Math.min(catchWindow.to, s0 + step);
      const paint = chunk(paints, s0);
      strip(paint, track, s0, s1, catchWindow.lateral, EDGE_LINE[0], PALETTE.catchWindow);
      strip(paint, track, s0, s1, EDGE_LINE[1], HALF_WIDTH, PALETTE.catchWindow);
    }
  }

  // Each launch pad: chevrons across the lane, pointing down the road.
  for (const pad of pieces(track.course, 'pad')) {
    for (const arm of padArms(pad)) {
      const [a, b, c, d] = arm.map((p) => point(track, p.s, paintAt(track, p.s, p.d), PAINT_LIFT));
      chunk(paints, arm[0].s).quad(a as Vec3, b as Vec3, c as Vec3, d as Vec3, PALETTE.padPaint);
    }
  }

  // Each prime: a band across the whole road, where the rule reads the line.
  for (const prime of pieces(track.course, 'prime')) {
    const [a, b, c, d] = primeLine(prime).map((p) =>
      point(track, p.s, paintAt(track, p.s, p.d), PAINT_LIFT),
    );
    chunk(paints, prime.at).quad(a as Vec3, b as Vec3, c as Vec3, d as Vec3, PALETTE.primePaint);
  }

  for (const cue of narrowingCues(track)) {
    const tip = cue.d - cue.side * 0.45;
    const p = chunk(cuePaints, cue.s);
    for (const direction of [-1, 1]) {
      const a = point(track, cue.s + direction * 0.9, cue.d, PAINT_LIFT);
      const b = point(track, cue.s, tip, PAINT_LIFT);
      const c = point(track, cue.s + 0.12, tip, PAINT_LIFT);
      const d = point(track, cue.s + direction * 0.9 + 0.12, cue.d, PAINT_LIFT);
      if (cue.side > 0) p.quad(d, c, b, a, PALETTE.edgeLine);
      else p.quad(a, b, c, d, PALETTE.edgeLine);
    }
  }
  const group = new Group();
  group.name = 'road';
  const asphaltMaterial = vertexLit(new MeshLambertMaterial({ vertexColors: true }));
  for (const [key, builder] of asphalts) {
    const mesh = new Mesh(builder.build(), asphaltMaterial);
    mesh.name = `asphalt-${key}`;
    mesh.userData.far = true;
    group.add(mesh);
  }
  const paintMaterial = new MeshBasicMaterial({
    vertexColors: true,
    polygonOffset: true,
    polygonOffsetFactor: PAINT_OFFSET.factor,
    polygonOffsetUnits: PAINT_OFFSET.units,
  });
  for (const [builders, prefix] of [
    [paints, 'paint'],
    [cuePaints, 'narrowing'],
  ] as const) {
    for (const [key, builder] of builders) {
      const mesh = new Mesh(builder.build(), paintMaterial);
      mesh.name = `${prefix}-${key}`;
      mesh.userData.far = true;
      group.add(mesh);
    }
  }
  return group;
}

/** The height of the shoulder's surface `lateral` metres from the centerline: it falls away from the road's edge. */
export function shoulderSurface(
  table: SceneryTable,
  track: Track,
  s: number,
  lateral: number,
): number {
  const road = toWorld(track, s, 0).y;
  const out = shoulderAt(table, s).out;
  return (
    road - (SHOULDER_DROP * Math.max(0, Math.min(lateral, out) - HALF_WIDTH)) / (out - HALF_WIDTH)
  );
}
