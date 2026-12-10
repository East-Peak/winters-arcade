import { setbackAt } from './widthPlacement';
import { toWorld } from '../track/query';
import type { Track } from '../track/types';
import { PROP_LIBRARY } from './props/index';
import type { Placement, Strip } from './roadside';
import type { Clear } from './treePlan';

/*
 * What a tree, a boulder or a cow keeps off, in plan view: a box for every placed thing that has a
 * body (its library size, turned the way it stands) and for every strip of road-colored ground (a
 * lane, a drive, a wash). Pure data; nothing here draws.
 */

/** The parked tractor with its disc harrow, as the library lists a prop: width, height, length (centered). */
export const TRACTOR_SIZE: readonly [number, number, number] = [3, 2.3, 7.6];

let sizes: Map<string, readonly [number, number, number]> | null = null;

/** The size of a placed prop (width, height, length), or undefined for a prop that is not in the library. */
export function sizeOf(prop: string): readonly [number, number, number] | undefined {
  // Read on first use: the library itself reaches this module.
  sizes ??= new Map([
    ...PROP_LIBRARY.map((p) => [p.id, p.size] as const),
    ['tractorDisc', TRACTOR_SIZE],
  ]);
  return sizes.get(prop);
}

/** Small, thin or deliberately on-the-road things that nothing needs to keep clear of. */
const SMALL =
  /^(spectator|vulture|mailbox|lampPost|crowdBarrier|courseTape|roadClosedBarrier|startGantry|concreteBridge|narrowBridge|trussBridge|highwayOverpass|highwaySign|stopSign|diamondSign|curveAdvisory|chevronBoard|paddlePost|mileMarker|countyShield|cattleCrossing|culvertHeadwall|pipeGate|yardTree|laundryLine|cattle:|latticeTower|radioMast|tractorDisc)/;
/** Things open to the sky: a tree's canopy must not hang over their middle. */
const OPEN =
  /^(tractorDisc|parkedCar|popupTent|portaToilet|haulingTruck|tractorWagon|wheelLine|hayStack|cattleGuard|waterTrough|stockTank)/;
const ROCK = /^(boulderCluster|rockOutcrop)/;

export const isRock = (prop: string): boolean => ROCK.test(prop);
export const isCow = (prop: string): boolean => prop.startsWith('cattle:');
export const isTractor = (prop: string): boolean => prop === 'tractorDisc';

export type ObstacleKind = 'solid' | 'open' | 'lane' | 'rock';

export interface Obstacle {
  readonly kind: ObstacleKind;
  readonly id: string;
  readonly x: number;
  readonly z: number;
  /** Half the width (local x) and half the length (local z), metres. */
  readonly hx: number;
  readonly hz: number;
  /** Turns local +z about +y (the sense of a placement's yaw). */
  readonly yaw: number;
}

/** Metres from (x, z) to the obstacle's box on the ground (0 inside it). */
export function distanceTo(o: Obstacle, x: number, z: number): number {
  const [dx, dz] = [x - o.x, z - o.z];
  const lx = dx * Math.cos(o.yaw) - dz * Math.sin(o.yaw);
  const lz = dx * Math.sin(o.yaw) + dz * Math.cos(o.yaw);
  return Math.hypot(Math.max(Math.abs(lx) - o.hx, 0), Math.max(Math.abs(lz) - o.hz, 0));
}

/** The box of a placed prop, if it has a body worth keeping clear of. */
export function obstacleOf(p: Placement): Obstacle | null {
  const size = p.building
    ? [p.building.width + 0.04, p.building.height, p.building.depth + 0.04]
    : sizeOf(p.prop);
  if (!size || (SMALL.test(p.prop) && !isTractor(p.prop))) return null;
  const kind = ROCK.test(p.prop) ? 'rock' : OPEN.test(p.prop) ? 'open' : 'solid';
  return { kind, id: p.prop, x: p.x, z: p.z, hx: size[0]! / 2, hz: size[2]! / 2, yaw: p.yaw };
}

/** The ground of a strip as a box: its length along the road, its width across it. */
export function laneOf(track: Track, s: Strip): Obstacle {
  const mid = toWorld(track, s.s, setbackAt(track, s.s, (s.side * (s.from + s.to)) / 2));
  return {
    kind: 'lane',
    id: 'lane',
    x: mid.x,
    z: mid.z,
    hx: (s.to - s.from) / 2,
    hz: s.width / 2,
    yaw: Math.atan2(Math.cos(mid.heading), Math.sin(mid.heading)),
  };
}

/** Every box of a plan: the placed things (rocks included) and the lanes. */
export function obstaclesOf(
  track: Track,
  placements: readonly Placement[],
  strips: readonly Strip[],
): Obstacle[] {
  return [
    ...placements.flatMap((p) => obstacleOf(p) ?? []),
    ...strips.map((s) => laneOf(track, s)),
  ];
}

/** A trunk's own room, metres. */
const TRUNK = 1.2;
/** How much of a crown may hang over each kind of ground: none over a lane's or a vehicle's middle, a quarter over a wall. */
const HANG: Readonly<Record<ObstacleKind, number>> = { open: 0.5, lane: 0.3, solid: 0, rock: 0 };
const CELL = 32;
const MOST = 9;

/**
 * A tree may not stand where its trunk would be in one of the boxes (a trunk's room round it), and over
 * a lane, a vehicle or a tent not where half its crown reaches the middle: "keep clear" for the planters.
 */
export function treeKeepOut(obstacles: readonly Obstacle[]): Clear {
  const cells = new Map<number, Obstacle[]>();
  const key = (i: number, j: number): number => i * 100003 + j;
  for (const o of obstacles) {
    const r = Math.hypot(o.hx, o.hz) + MOST;
    for (let i = Math.floor((o.x - r) / CELL); i <= Math.floor((o.x + r) / CELL); i++) {
      for (let j = Math.floor((o.z - r) / CELL); j <= Math.floor((o.z + r) / CELL); j++) {
        const list = cells.get(key(i, j));
        if (list) list.push(o);
        else cells.set(key(i, j), [o]);
      }
    }
  }
  return (x, z, crown = 0) =>
    (cells.get(key(Math.floor(x / CELL), Math.floor(z / CELL))) ?? []).some(
      (o) => distanceTo(o, x, z) < TRUNK + HANG[o.kind] * crown,
    );
}
