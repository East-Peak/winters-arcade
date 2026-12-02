import type { BufferGeometry } from 'three';
import { PERSON_SCALE } from '../personBody';
import type { Placement } from '../roadside';
import type { PropBuilder } from './propKit';
import { mailboxClusterLump } from './roadKit';
import { type Anchor, crowdBarrierLump, gantryLump, lampPostLump } from './streetKit';

/*
 * The roadside things that are built smooth, in the riders' material, at the riders' scale: they
 * stand in a tile as figures (a near model and a far one, swapped by distance) instead of as flat
 * triangles. The library keeps its cheap model of each for the prop sheet.
 */

const S = PERSON_SCALE;

interface Pair {
  readonly near: BufferGeometry;
  readonly far: BufferGeometry;
}
const cache = new Map<string, Pair>();
const pair = (key: string, make: (near: boolean) => { build(): BufferGeometry }): Pair => {
  let p = cache.get(key);
  if (!p) {
    p = { near: make(true).build(), far: make(false).build() };
    cache.set(key, p);
  }
  return p;
};

/** The props drawn smooth, and the scale each is drawn at. */
export const SMOOTH_PROPS: Readonly<Record<string, number>> = {
  crowdBarrier: S,
  lampPost: S,
  startGantry: 1,
  mailboxCluster: S,
};

/** The flat props drawn at the riders' scale (their frame is scaled; they stay crisp, flat-shaded). */
export const SCALED_FLAT: ReadonlySet<string> = new Set([
  'stopSign',
  'diamondSign:arrowLeft',
  'diamondSign:arrowRight',
  'diamondSign:curveLeft',
  'diamondSign:curveRight',
  'diamondSign:narrowBridge',
  'chevronBoard',
]);

/** How far from a gantry a lamp post still gets a string of bunting to it, metres. */
const BUNTING_REACH = 20;

/**
 * Stands a smooth prop at its placement (the builder is in the placement's frame already). The gantry
 * is strung with bunting to the lamp posts near it, found among `all` and put in its own frame.
 */
export function plantSmooth(b: PropBuilder, p: Placement, all: readonly Placement[]): void {
  const scale = SMOOTH_PROPS[p.prop];
  if (scale === undefined) return;
  if (p.prop === 'startGantry') {
    const [cos, sin] = [Math.cos(p.yaw), Math.sin(p.yaw)];
    const anchors: Anchor[] = [];
    for (const lamp of all) {
      if (lamp.prop !== 'lampPost') continue;
      const [dx, dz] = [lamp.x - p.x, lamp.z - p.z];
      // The inverse of the frame's turn: the lamp in the gantry's own x (across) and z (along).
      const x = dx * cos - dz * sin;
      const z = dx * sin + dz * cos;
      if (Math.hypot(x, z) > BUNTING_REACH || Math.abs(x) < 5) continue;
      anchors.push([x, lamp.y - p.y + 3.95 * S, z]);
    }
    const near = gantryLump(anchors, true).build();
    const far = gantryLump(anchors, false).build();
    b.placeObject(near, scale, far);
    return;
  }
  const { near, far } = pair(p.prop, (isNear) =>
    p.prop === 'crowdBarrier'
      ? crowdBarrierLump(isNear)
      : p.prop === 'mailboxCluster'
        ? mailboxClusterLump(isNear)
        : lampPostLump(isNear),
  );
  b.placeObject(near, scale, far);
}
