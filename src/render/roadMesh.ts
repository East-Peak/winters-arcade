import { Group, Mesh, MeshBasicMaterial, MeshLambertMaterial } from 'three';
import { toWorld } from '../track/query';
import { type Track } from '../track/types';
import { MeshBuilder, type Vec3 } from './meshBuilder';
import { PALETTE } from './palette';

const HALF_WIDTH = 3.5;
const SHOULDER_OUT = 8.5;
const SHOULDER_DROP = 0.9;
const PAINT_LIFT = 0.04;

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
    point(track, s0, d0, PAINT_LIFT),
    point(track, s0, d1, PAINT_LIFT),
    point(track, s1, d1, PAINT_LIFT),
    point(track, s1, d0, PAINT_LIFT),
    color,
  );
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
 * the line the whole game is about — white edge lines, and dirt shoulders that fall
 * away to meet the terrain.
 */
export function buildRoad(track: Track, catchWindows: readonly CatchWindow[]): Group {
  const asphalt = new MeshBuilder();
  const paint = new MeshBuilder();
  const { step, length } = track;

  for (let s0 = 0; s0 < length; s0 += step) {
    const s1 = Math.min(length, s0 + step);
    const band = Math.round(s0 / step) % 2 === 0 ? PALETTE.asphalt : PALETTE.asphaltAlt;
    const l0 = point(track, s0, -HALF_WIDTH);
    const r0 = point(track, s0, HALF_WIDTH);
    const l1 = point(track, s1, -HALF_WIDTH);
    const r1 = point(track, s1, HALF_WIDTH);
    asphalt.quad(l0, r0, r1, l1, band);

    for (const side of [-1, 1] as const) {
      const in0 = side < 0 ? l0 : r0;
      const in1 = side < 0 ? l1 : r1;
      const out0 = point(track, s0, side * SHOULDER_OUT, -SHOULDER_DROP);
      const out1 = point(track, s1, side * SHOULDER_OUT, -SHOULDER_DROP);
      if (side < 0) asphalt.quad(out0, in0, in1, out1, PALETTE.dirt);
      else asphalt.quad(in0, out0, out1, in1, PALETTE.dirt);
    }

    strip(paint, track, s0, s1, -0.22, -0.08, PALETTE.yellowLine);
    strip(paint, track, s0, s1, 0.08, 0.22, PALETTE.yellowLine);
    strip(paint, track, s0, s1, -EDGE_LINE[1], -EDGE_LINE[0], PALETTE.edgeLine);
    strip(paint, track, s0, s1, EDGE_LINE[0], EDGE_LINE[1], PALETTE.edgeLine);
  }

  // Each feed zone's catch window, tinted onto the tarmac so you can see where to ride.
  for (const catchWindow of catchWindows) {
    for (let s0 = catchWindow.from; s0 < catchWindow.to; s0 += step) {
      const s1 = Math.min(catchWindow.to, s0 + step);
      strip(paint, track, s0, s1, catchWindow.lateral, EDGE_LINE[0], PALETTE.catchWindow);
      strip(paint, track, s0, s1, EDGE_LINE[1], HALF_WIDTH, PALETTE.catchWindow);
    }
  }

  const group = new Group();
  group.name = 'road';
  group.add(
    new Mesh(asphalt.build(), new MeshLambertMaterial({ vertexColors: true, flatShading: true })),
  );
  const paintMaterial = new MeshBasicMaterial({
    vertexColors: true,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  group.add(new Mesh(paint.build(), paintMaterial));
  return group;
}
