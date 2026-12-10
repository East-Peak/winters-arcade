import { bench, planterShrub } from './townKit';
import { bikeRack } from './parkedBike';
import { PERSON_SCALE } from '../personBody';
import type { Placement } from '../roadside';
import type { BufferGeometry } from 'three';
import { BUILDING_NEAR, buildingSeed } from './buildingKit';
import { PROP_LIBRARY } from './index';
import { lazyPair } from './lazyPair';
import { PropBuilder } from './propKit';
import { treeLump } from './treeKit';
import { laundryLump, windmillTowerLump } from './momentKit';
import {
  haulingTruckLump,
  standpipeLump,
  TRACTOR_SEAT,
  tractorDriver,
  tractorWagonLump,
} from './farmKit';
import { mailboxClusterLump } from './roadKit';
import { CATTLE_COATS, drawAnimal, headLowered, headTurned } from './animals';
import { CATTLE, type CattleId, type CattlePose } from './ranchKit';
import {
  type Anchor,
  crowdBarrierLump,
  gantryLump,
  gantryWithSway,
  lampPostLump,
} from './streetKit';

/*
 * The roadside things that are built smooth, in the riders' material, at the riders' scale: they
 * stand in a tile as figures (a near model and a far one, swapped by distance) instead of as flat
 * triangles. The library keeps its cheap model of each for the prop sheet.
 */

const S = PERSON_SCALE;
/** The range cattle are 2.6 m nose to tail: the pack's 2.4 m cow, scaled up to that. */
const COW_SCALE = 2.6 / 2.4;

/** The props drawn smooth, and the scale each is drawn at. */
export const SMOOTH_PROPS: Readonly<Record<string, number>> = {
  streetBench: 1,
  streetPlanter: 1,
  parkedBikes: 1,
  crowdBarrier: S,
  lampPost: S,
  startGantry: 1,
  mailboxCluster: S,
  // The buildings keep their real size; the yard tree is the smooth oak, a little smaller.
  ruralHouse: 1,
  farmhouse: 1,
  'barn:red': 1,
  'barn:white': 1,
  shed: 1,
  pumpHouse: 1,
  tankHouse: 1,
  produceStand: 1,
  brickStorefront: 1,
  roundedCornerBlock: 1,
  schoolBuilding: 1,
  yardTree: 0.62,
  // The farm machines, at the riders' scale.
  tractorWagon: S,
  haulingTruck: S,
  standpipe: S,
  // The moments of life: the washing line and the windmill's tower, at real size.
  laundryLine: S,
  windmill: 1,
  // Range cattle, at the riders' scale: the head turns to watch the rider.
  ...Object.fromEntries(CATTLE.map((id) => [id, COW_SCALE])),
  // The pack's cow and horse (the hero ones at the ranch fence), the pack's sheep: at real size, the heads of the first two
  // turn to the rider like the cattle's.
  cow: 1,
  horse: 1,
  sheep: 1,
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
  'curveAdvisory:left',
  'curveAdvisory:right',
  'cattleCrossing',
  'countyShield',
  'paddlePost',
  'mileMarker',
  'cattleGuard',
  'waterTrough',
  'stockTank',
  'popupTent:0',
  'popupTent:1',
  'popupTent:2',
  'portaToilet:0',
  'portaToilet:1',
]);

const TAGS: Readonly<Record<string, string>> = {
  crowdBarrier: 'barriers',
  lampPost: 'lamps',
  mailboxCluster: 'mailboxes',
  tractorWagon: 'farm machines',
  haulingTruck: 'farm machines',
  standpipe: 'farm machines',
  laundryLine: 'life',
  windmill: 'life',
  ...Object.fromEntries(CATTLE.map((id) => [id, 'cattle'])),
  cow: 'animals',
  horse: 'animals',
  sheep: 'animals',
};

/** How far from a gantry a lamp post still gets a string of bunting to it, metres. */
const BUNTING_REACH = 20;

/**
 * Stands a smooth prop at its placement (the builder is in the placement's frame already). The gantry
 * is strung with bunting to the lamp posts near it, found among `all` and put in its own frame.
 */
/** A flat-shaded builder's triangles as an indexed geometry with face normals (so it can stand in a tile as a figure). */
export function flatGeometry(draw: (b: PropBuilder) => void): BufferGeometry {
  const b = new PropBuilder();
  draw(b);
  const g = b.build();
  const n = g.getAttribute('position').count;
  g.setIndex(Array.from({ length: n }, (_, i) => i));
  g.computeVertexNormals();
  return g;
}

/**
 * The pack's cow, horse or sheep: the full model near (the cow's and horse's head turns, motion kind 3, and a grazing cow's
 * head is down), its clustered copy far, in the coat of the cattle id.
 */
function packLump(prop: string, near: boolean, pose: CattlePose): { build(): BufferGeometry } {
  const name = prop === 'sheep' || prop === 'horse' ? prop : 'cow';
  const colors = CATTLE_COATS[prop as CattleId];
  return {
    build: () => {
      const g = flatGeometry((fb) =>
        drawAnimal(fb, name, { far: !near, ...(colors ? { colors } : {}) }),
      );
      if (!near || name === 'sheep') return g;
      const turned = headTurned(g, name);
      return pose === 'grazing' && name === 'cow' ? headLowered(turned, name) : turned;
    },
  };
}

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
    b.tag = 'gantry';
    b.placeObject(
      () => gantryWithSway(gantryLump(anchors, true).build()),
      scale,
      () => gantryLump(anchors, false).build(),
    );
    return;
  }
  if (p.prop === 'streetBench' || p.prop === 'streetPlanter' || p.prop === 'parkedBikes') {
    const { near, far } = lazyPair(p.prop, (isNear) => ({
      build: () =>
        flatGeometry((fb) => {
          // These pieces used to be baked into the near building only.
          if (!isNear) return;
          if (p.prop === 'streetBench') bench(fb, 0, 0);
          else if (p.prop === 'streetPlanter') planterShrub(fb, 0, 0);
          else bikeRack(fb);
        }),
    }));
    b.tag = 'buildings';
    b.placeObject(near, scale, far);
    return;
  }
  if (p.prop in BUILDING_NEAR) {
    // A building: the near model has the parts a real one has; the far one is the library's cheap model.
    const seed = buildingSeed(p.s);
    const spec = PROP_LIBRARY.find((q) => q.id === p.prop)!;
    const { near, far } = lazyPair(`${p.prop}|${seed}|${!!p.separateFurniture}`, (isNear) => ({
      build: () =>
        flatGeometry((fb) =>
          isNear ? BUILDING_NEAR[p.prop]!(fb, seed, !p.separateFurniture) : spec.build(fb),
        ),
    }));
    b.tag = 'buildings';
    b.placeObject(near, scale, far);
    return;
  }
  if (p.prop === 'yardTree') {
    const { near, far } = lazyPair('yardTree', (isNear) => treeLump('valleyOak', 0, 2, isNear));
    b.tag = 'trees';
    b.placeObject(near, [scale, scale, scale], far);
    return;
  }
  // A cow's variant is its pose: 0 head up, 1 grazing.
  const pose: CattlePose = p.variant === 1 ? 'grazing' : 'standing';
  const { near, far } = lazyPair(`${p.prop}|${pose}`, (isNear) =>
    (CATTLE as readonly string[]).includes(p.prop) || ['cow', 'horse', 'sheep'].includes(p.prop)
      ? packLump(p.prop, isNear, pose)
      : p.prop === 'laundryLine'
        ? laundryLump(isNear)
        : p.prop === 'windmill'
          ? windmillTowerLump(isNear)
          : p.prop === 'tractorWagon'
            ? tractorWagonLump(isNear)
            : p.prop === 'haulingTruck'
              ? haulingTruckLump(isNear)
              : p.prop === 'standpipe'
                ? standpipeLump(isNear)
                : p.prop === 'crowdBarrier'
                  ? crowdBarrierLump(isNear)
                  : p.prop === 'mailboxCluster'
                    ? mailboxClusterLump(isNear)
                    : lampPostLump(isNear),
  );
  b.tag = TAGS[p.prop] ?? 'other';
  b.placeObject(near, scale, far);
  if (p.prop === 'tractorWagon') standDriver(b);
}

/** The tractor's driver on his seat, in the frame of a tractor standing at the builder's frame (rider scale). */
export function standDriver(b: PropBuilder): void {
  b.at([0, TRACTOR_SEAT.footY * S, TRACTOR_SEAT.x * S], 0, () => {
    b.tag = 'people';
    b.placeFigure(
      () => tractorDriver(false),
      S,
      () => tractorDriver(true),
    );
  });
}
