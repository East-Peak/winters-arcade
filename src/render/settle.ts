import { toWorld } from '../track/query';
import type { Track } from '../track/types';
import { distanceTo, isCow, isRock, obstacleOf, obstaclesOf, type Obstacle } from './keepOut';
import type { Line } from './lines';
import { hash2 } from './noise';
import type { Placement, Ranch, RoadsidePlan } from './roadside';
import { shoulderAt, type SceneryTable, type Side } from './sceneryZones';
import { pieces } from '../track/course';
import type { TerrainField } from './terrainField';
import { surfaceAt } from './terrainMesh';

/*
 * The last pass of the roadside plan, after everything else stands: the rocks move off the lanes and
 * the gear, the ranch herds spread over open pasture (and drink with their heads over the water), and
 * the tractor is parked in the open. Pure and deterministic: the same ground gives the same places.
 */

/** A cow is 2.6 m nose to tail at the riders' scale; its head reaches this far ahead of its middle, metres. */
const HEAD = 1.4;
/** The round stock tank's radius, metres: a cow stands at its rim with its head just over the water. */
const TANK_RADIUS = 1.5;
const RIM = HEAD + TANK_RADIUS - 0.25;
/** A trough's middle to a cow standing at its long side, so the head reaches over the rim, metres. */
const TROUGH_SIDE = HEAD + 0.35 - 0.3;

export interface Ground {
  readonly track: Track;
  readonly field: TerrainField;
  /** The placed things, the rocks and the lanes: the ground other things keep off. */
  readonly boxes: readonly Obstacle[];
  /** The fences' posts: a cow keeps off a fence. */
  readonly fences: readonly Line[];
}

/** A placement of `prop` on the ground at world (x, z). */
function standAt(
  g: Ground,
  prop: string,
  x: number,
  z: number,
  yaw: number,
  s: number,
  lateral: number,
  variant?: number,
): Placement {
  return {
    prop,
    x,
    y: surfaceAt(g.field, x, z) - 0.05,
    z,
    yaw,
    s,
    lateral,
    ...(variant === undefined ? {} : { variant }),
  };
}

const facing = (yaw: number): [number, number] => [Math.sin(yaw), Math.cos(yaw)];

function nearFence(g: Ground, x: number, z: number, room: number): boolean {
  for (const line of g.fences) {
    if (line.kind === 'pole') continue;
    for (let i = 0; i + 1 < line.points.length; i++) {
      const [a, b] = [line.points[i]!, line.points[i + 1]!];
      const [dx, dz] = [b.x - a.x, b.z - a.z];
      const t = Math.max(
        0,
        Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1)),
      );
      if (Math.hypot(a.x + dx * t - x, a.z + dz * t - z) < room) return true;
    }
  }
  return false;
}

/** Rocks: where a rock may stand, off lanes and off the gear (its own middle clear of each). */
export function rockMayStand(g: Ground, rock: Obstacle, x: number, z: number): boolean {
  const room = Math.min(rock.hx, rock.hz) + 0.3;
  return g.boxes.every((o) => o.kind === 'rock' || distanceTo(o, x, z) >= room);
}

/**
 * The nearest place a rock off its spot may stand: first along the road, then outward, a step at a
 * time; null if the hillside has none within 30 m.
 */
export function movedRock(
  g: Ground,
  p: Placement,
  rock: Obstacle,
  shoulderOut: number,
): Placement | null {
  if (rockMayStand(g, rock, p.x, p.z)) return p;
  const side: Side = p.lateral < 0 ? -1 : 1;
  for (let r = 1.5; r <= 30; r += 1.5) {
    for (const [ds, dl] of [
      [r, 0],
      [-r, 0],
      [0, r],
      [r, r],
      [-r, r],
    ] as const) {
      const lateral = Math.abs(p.lateral) + dl;
      if (lateral < shoulderOut + 1) continue;
      const to = toWorld(g.track, p.s + ds, side * lateral);
      if (!rockMayStand(g, rock, to.x, to.z)) continue;
      return {
        ...p,
        x: to.x,
        z: to.z,
        y: surfaceAt(g.field, to.x, to.z) - 0.05,
        s: p.s + ds,
        lateral: side * lateral,
      };
    }
  }
  return null;
}

const COATS = ['cattle:angus', 'cattle:red', 'cattle:hereford'] as const;
/** Cattle: head up (0) or head down grazing (1). */
const HEAD_UP = 0;
const GRAZING = 1;

/** Is there room for a cow at (x, z) turned `yaw`: body and head off the gear, rocks, lanes, fences, and the herd? */
function room(g: Ground, herd: readonly Placement[], x: number, z: number, yaw: number): boolean {
  const [fx, fz] = facing(yaw);
  const [hx, hz] = [x + fx * HEAD, z + fz * HEAD];
  if (
    g.boxes.some(
      (o) => distanceTo(o, x, z) < (o.kind === 'rock' ? 1.8 : 1.6) || distanceTo(o, hx, hz) < 1,
    )
  )
    return false;
  if (nearFence(g, x, z, 1.8) || nearFence(g, hx, hz, 1.2)) return false;
  return herd.every(
    (o) => Math.hypot(o.x - x, o.z - z) >= 3.2 && Math.hypot(o.x - hx, o.z - hz) >= 1.8,
  );
}

/** Room for a cow at the water: off everything but the gear it drinks from, and off the herd and the fences. */
function drinkingRoom(
  g: Ground,
  herd: readonly Placement[],
  water: Placement,
  x: number,
  z: number,
  yaw: number,
): boolean {
  const [fx, fz] = facing(yaw);
  const clear = g.boxes.every(
    (o) =>
      (o.x === water.x && o.z === water.z) ||
      (distanceTo(o, x, z) >= 1.6 && distanceTo(o, x + fx * HEAD, z + fz * HEAD) >= 0.8),
  );
  return (
    clear && !nearFence(g, x, z, 1.8) && herd.every((o) => Math.hypot(o.x - x, o.z - z) >= 3.2)
  );
}

/**
 * A ranch's herd of six: two cows at the round tank, facing the water, one
 * at the trough, three grazing in the open pasture behind the fence, each turned its own way.
 */
export function planHerd(g: Ground, r: Ranch): Placement[] {
  const herd: Placement[] = [];
  const coat = (k: number): string => COATS[(k + r.n) % 3]!;
  const turned = (x: number, z: number, toX: number, toZ: number): number =>
    Math.atan2(toX - x, toZ - z);
  const lateralAt = (l: number): number => r.side * l;
  // At the tank: round its rim, the head over the water, the pipe's side (local +x) left free.
  const atTank = (tank: Placement | null, k: number): void => {
    if (!tank) return;
    const start = hash2(r.n, k, 91) * Math.PI * 2;
    const pipe = Math.atan2(-Math.sin(tank.yaw), Math.cos(tank.yaw));
    for (let step = 0; step < 16; step++) {
      const a = start + (step / 16) * Math.PI * 2;
      if (Math.cos(a - pipe) > 0.7) continue;
      const [x, z] = [tank.x + Math.cos(a) * RIM, tank.z + Math.sin(a) * RIM];
      const yaw = turned(x, z, tank.x, tank.z);
      if (!drinkingRoom(g, herd, tank, x, z, yaw)) continue;
      herd.push(standAt(g, coat(herd.length), x, z, yaw, tank.s, tank.lateral, GRAZING));
      return;
    }
  };
  // At the trough: along its long side, the head reaching over the rim.
  const atTrough = (trough: Placement | null): void => {
    if (!trough) return;
    const across: [number, number] = [Math.cos(trough.yaw), -Math.sin(trough.yaw)];
    const along: [number, number] = [Math.sin(trough.yaw), Math.cos(trough.yaw)];
    for (const [side, dz] of [
      [1, 0],
      [-1, 0],
      [1, 0.7],
      [-1, -0.7],
    ] as const) {
      const x = trough.x + across[0] * side * TROUGH_SIDE + along[0] * dz;
      const z = trough.z + across[1] * side * TROUGH_SIDE + along[1] * dz;
      const yaw = turned(x, z, trough.x + along[0] * dz, trough.z + along[1] * dz);
      if (!drinkingRoom(g, herd, trough, x, z, yaw)) continue;
      herd.push(standAt(g, coat(herd.length), x, z, yaw, trough.s, trough.lateral, GRAZING));
      return;
    }
  };
  atTank(r.tank, 1);
  atTank(r.tank, 2);
  atTrough(r.trough);
  // The rest graze in the pasture, behind the fence, off the drive's side.
  for (let k = 0; k < 120 && herd.length < 6; k++) {
    const along = (hash2(k, r.n, 75) - 0.5) * 70;
    if (Math.abs(along) < 6) continue;
    const l = r.lateral + 4 + hash2(k, r.n, 76) * 20;
    const at = toWorld(g.track, r.s + along, lateralAt(l));
    const yaw = hash2(k, r.n, 77) * Math.PI * 2;
    if (!room(g, herd, at.x, at.z, yaw)) continue;
    herd.push(
      standAt(
        g,
        coat(herd.length),
        at.x,
        at.z,
        yaw,
        r.s + along,
        lateralAt(l),
        herd.length === 5 ? HEAD_UP : GRAZING,
      ),
    );
  }
  return herd;
}

/**
 * A ranch's detailed animals, close to the road where the riders pass: two horses and a llama just inside the
 * fence, turned toward the road (the ranch on the right also has two sheep; the herd's cows are the pack's cow too). Each
 * stands where there is room, off the gear, rocks, lanes, fences and the herd, trying places in a fixed order.
 */
export function planHeroes(g: Ground, r: Ranch, herd: readonly Placement[]): Placement[] {
  const out: Placement[] = [];
  const wanted: readonly { prop: string; from: number; to: number; road: boolean }[] = [
    { prop: 'horse', from: 3.5, to: 6, road: true },
    { prop: 'horse', from: 3.5, to: 6, road: true },
    { prop: 'llama', from: 3.5, to: 6, road: true },
    ...(r.side > 0
      ? [
          { prop: 'sheep', from: 4, to: 9, road: true },
          { prop: 'sheep', from: 4, to: 9, road: true },
        ]
      : []),
  ];
  wanted.forEach((want, w) => {
    for (let k = 0; k < 160; k++) {
      const along = (hash2(k, r.n * 8 + w, 85) < 0.5 ? -1 : 1) * (12 + hash2(k, w, 86) * 28);
      const l = r.lateral + want.from + hash2(k, w, 87) * (want.to - want.from);
      const at = toWorld(g.track, r.s + along, r.side * l);
      const yaw = want.road
        ? Math.atan2(
            toWorld(g.track, r.s + along, 0).x - at.x,
            toWorld(g.track, r.s + along, 0).z - at.z,
          ) +
          (hash2(k, w, 88) - 0.5) * 0.8
        : hash2(k, w, 89) * Math.PI * 2;
      if (!room(g, [...herd, ...out], at.x, at.z, yaw)) continue;
      out.push(standAt(g, want.prop, at.x, at.z, yaw, r.s + along, r.side * l));
      return;
    }
  });
  return out;
}

/** Is (x, z) open ground for a tractor: off lanes, gear, rocks and cows by a body's length? */
export function openFor(
  g: Ground,
  cows: readonly Placement[],
  x: number,
  z: number,
  onDrive: boolean,
): boolean {
  return (
    // On a farm drive, the drive's own ground is where it stands; every other lane is kept off.
    g.boxes.every(
      (o) => (onDrive && o.kind === 'lane') || distanceTo(o, x, z) >= (o.kind === 'lane' ? 4 : 5),
    ) && cows.every((c) => Math.hypot(c.x - x, c.z - z) >= 7)
  );
}

/**
 * The last pass over a roadside plan: the rocks off the lanes and the gear, the herds over open pasture, the
 * tractor in the open (on the nearest farm drive, else in the field beside the road), and a disc round each
 * herd and the tractor for the trees. Returns the plan with those changes.
 */
export function settleRoadside(
  track: Track,
  field: TerrainField,
  table: SceneryTable,
  plan: RoadsidePlan,
): RoadsidePlan {
  const bodies = (p: Placement): boolean => !isRock(p.prop) && !isCow(p.prop);
  const fixed = obstaclesOf(track, plan.placements.filter(bodies), plan.strips);
  const ground = (boxes: readonly Obstacle[]): Ground => ({
    track,
    field,
    boxes,
    fences: plan.lines,
  });
  const feet = [...plan.footprints];
  // The rocks, moved the least that clears them.
  const rocks: Obstacle[] = [];
  const out: Placement[] = [];
  for (const p of plan.placements) {
    const rock = isRock(p.prop) ? obstacleOf(p) : null;
    if (!rock) {
      out.push(p);
      continue;
    }
    const to = movedRock(ground(fixed), p, rock, shoulderAt(table, p.s).out);
    if (!to) continue;
    const foot = feet.findIndex((f) => f.x === p.x && f.z === p.z);
    if (foot >= 0) feet[foot] = { ...feet[foot]!, x: to.x, z: to.z };
    out.push(to);
    rocks.push(obstacleOf(to)!);
  }
  // The herds.
  const g = ground([...fixed, ...rocks]);
  const cows: Placement[] = [];
  for (const ranch of plan.ranches) {
    const herd = planHerd(g, ranch);
    for (const cow of herd) {
      cows.push(cow);
      feet.push({ x: cow.x, z: cow.z, r: 2.4 });
    }
    // The detailed animals by the fence stand apart from the herd; the tractor keeps off them as off the cows.
    for (const hero of planHeroes(g, ranch, herd)) {
      cows.push(hero);
      feet.push({ x: hero.x, z: hero.z, r: 2.4 });
    }
  }
  out.push(...cows);
  // The tractor: on the nearest farm drive, else in the field.
  const feed = pieces(track.course, 'feed')[0];
  if (!feed) return { ...plan, placements: out, footprints: feet };
  const target = feed.end + 130;
  const park = (s: number, side: Side, lateral: number, outward: boolean): Placement | null => {
    const at = toWorld(track, s, side * lateral);
    if (!openFor(g, cows, at.x, at.z, outward)) return null;
    const next = toWorld(track, s, side * (lateral + 4));
    const [dx, dz] = outward
      ? [next.x - at.x, next.z - at.z]
      : [Math.cos(at.heading), Math.sin(at.heading)];
    return {
      prop: 'tractorDisc',
      x: at.x,
      y: surfaceAt(field, at.x, at.z) - 0.05,
      z: at.z,
      yaw: Math.atan2(dx, dz),
      s,
      lateral: side * lateral,
    };
  };
  let tractor =
    [...plan.drives]
      .filter((d) => Math.abs(d.s - target) < 300)
      .sort((a, b) => Math.abs(a.s - target) - Math.abs(b.s - target))
      .map((d) => park(d.s, d.side, d.to - 22, true))
      .find((q) => q !== null) ?? null;
  for (let k = 0; !tractor && k < 40; k++) {
    const ds = Math.ceil(k / 2) * 12 * (k % 2 === 0 ? 1 : -1);
    for (const side of [-1, 1] as const)
      for (const lateral of [28, 34, 40, 46]) tractor ??= park(target + ds, side, lateral, false);
  }
  if (tractor) {
    out.push(tractor);
    feet.push({ x: tractor.x, z: tractor.z, r: 5 });
  }
  return { ...plan, placements: out, footprints: feet };
}
