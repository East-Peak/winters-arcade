import { registeredLook } from './defaultLook';
import { inFinishCrowd } from './finishCrowd';
import { roadRibbonClear } from './roadRibbon';
import { edgeAt, setbackAt, maximumEdge } from './widthPlacement';
import { ARCH_POST, archPosts } from './archPosts';
import { reserveStreet, sidewalkContains } from './streetOccupancy';
import { furnitureOf } from './props/townFurniture';
import { buildingSeed } from './props/buildingKit';
import { pieces } from '../track/course';
import { toWorld } from '../track/query';
import type { Track } from '../track/types';
import type { Placement } from './roadside';
import type { UrbanStyle } from './defaultLook';
import { hash2 } from './noise';

export interface StreetBox extends Placement {
  readonly anchorId?: string;
  readonly critical?: boolean;
  readonly stretch?: string;
  readonly hx: number;
  readonly hz: number;
}
export interface StreetCorner {
  readonly gameM: number;
  readonly turnDeg: number;
}
const local = (p: StreetBox, x: number, z: number): [number, number] => {
  const dx = x - p.x,
    dz = z - p.z;
  return [dx * Math.cos(p.yaw) - dz * Math.sin(p.yaw), dx * Math.sin(p.yaw) + dz * Math.cos(p.yaw)];
};

/** Slab intersection against an expanded box. Conservative for the road ribbon's swept width:
 * checks whole segments (not only samples), including the closing segment at the lap seam. */
export function roadClear(track: Track, p: StreetBox, margin = 0): boolean {
  if (track.widthProfile) return roadRibbonClear(track, p, margin);
  const points = track.samples;
  const pad = track.roadWidth / 2 + margin;
  // A conservative world AABB of the expanded rotated slab avoids transforms for
  // remote segments. Include the padding on both local axes, just like the exact test.
  const c = Math.abs(Math.cos(p.yaw)),
    sn = Math.abs(Math.sin(p.yaw));
  const rx = c * (p.hx + pad) + sn * (p.hz + pad);
  const rz = sn * (p.hx + pad) + c * (p.hz + pad);
  for (let i = 0; i < points.length; i++) {
    const a = points[i]!,
      b = points[(i + 1) % points.length]!;
    if (i === points.length - 1 && !track.course.loop) break;
    if (
      Math.min(a.x, b.x) > p.x + rx ||
      Math.max(a.x, b.x) < p.x - rx ||
      Math.min(a.z, b.z) > p.z + rz ||
      Math.max(a.z, b.z) < p.z - rz
    )
      continue;
    const u = local(p, a.x, a.z),
      v = local(p, b.x, b.z);
    let lo = 0,
      hi = 1;
    for (const axis of [0, 1] as const) {
      const extent = (axis === 0 ? p.hx : p.hz) + pad;
      const delta = v[axis] - u[axis];
      if (Math.abs(delta) < 1e-9) {
        if (Math.abs(u[axis]) > extent) {
          hi = -1;
          break;
        }
      } else {
        const t0 = (-extent - u[axis]) / delta,
          t1 = (extent - u[axis]) / delta;
        lo = Math.max(lo, Math.min(t0, t1));
        hi = Math.min(hi, Math.max(t0, t1));
      }
    }
    if (lo <= hi) return false;
  }
  return true;
}

/** Separating axes for two oriented building envelopes, including their furniture. */
export function boxesOverlap(a: StreetBox, b: StreetBox): boolean {
  for (const yaw of [a.yaw, b.yaw]) {
    for (const axis of [yaw, yaw + Math.PI / 2]) {
      const x = Math.cos(axis),
        z = -Math.sin(axis);
      const radius = (p: StreetBox) =>
        p.hx * Math.abs(x * Math.cos(p.yaw) - z * Math.sin(p.yaw)) +
        p.hz * Math.abs(x * Math.sin(p.yaw) + z * Math.cos(p.yaw));
      if (Math.abs((a.x - b.x) * x + (a.z - b.z) * z) >= radius(a) + radius(b)) return false;
    }
  }
  return true;
}

/** Render-only street dressing. No random state, terrain queries, or renderer dependencies.
 * The envelopes include near-model awnings, benches and bikes, not just the far-model wall. */
export function planUrban(
  track: Track,
  style: UrbanStyle | undefined,
  corners: readonly StreetCorner[] = [],
  actorScale = 1,
): { buildings: StreetBox[]; placements: Placement[] } {
  const buildings: StreetBox[] = [],
    placements: Placement[] = [];
  if (!style) return { buildings, placements };
  const city = style === 'city-streets';
  const airport = style === 'airport-flat-open';
  // Measured campus looks get parking setbacks; preserve legacy frontage recipes.
  const campus =
    style === 'business-park' && registeredLook(track.course.id)?.biome === 'business-park';
  const wrap = (s: number) => ((s % track.length) + track.length) % track.length;
  const distance = (a: number, b: number) => {
    const d = Math.abs(wrap(a) - wrap(b));
    return Math.min(d, track.length - d);
  };
  const bends = track.samples.filter((p) => Math.abs(p.curvature) > 0.008);
  const clearCorner = (s: number, half: number) =>
    corners.every((c) => distance(s, c.gameM) >= 24 + half) &&
    (!city || bends.every((c) => distance(s, c.s) >= 12 + half));
  const seed = [...track.course.id].reduce((n, c) => (Math.imul(n, 31) + c.charCodeAt(0)) | 0, 0);
  const place = (prop: string, s: number, side: number, lateral: number): Placement => {
    lateral = Math.abs(setbackAt(track, s, side * lateral));
    const p = toWorld(track, wrap(s), side * lateral);
    return {
      prop,
      x: p.x,
      y: p.y + 0.15,
      z: p.z,
      s: wrap(s),
      lateral: side * lateral,
      yaw: Math.atan2(-side * Math.cos(p.heading), -side * Math.sin(p.heading)),
    };
  };
  const step = city ? 17.5 : airport ? 900 : 60;
  for (let s = step / 2; s < track.length; s += step) {
    for (const side of airport ? [Math.round(s / step) % 2 ? 1 : -1] : [-1, 1]) {
      const hx = city ? 8.5 : 17.5,
        hz = city ? 10.5 : 15;
      if (!clearCorner(s, hx)) continue;
      const p: StreetBox = {
        ...place(
          city
            ? hash2(Math.round(s), side, seed) < 0.5
              ? 'brickStorefront'
              : 'roundedCornerBlock'
            : 'officeBlock',
          s,
          side,
          city ? 18.5 : campus ? 40 : 30,
        ),
        hx,
        hz,
        ...(city ? { separateFurniture: true } : {}),
      };
      if (roadClear(track, p, 1) && buildings.every((b) => !boxesOverlap(p, b))) buildings.push(p);
    }
  }
  placements.push(...buildings);
  const occupied = [...buildings];
  if (city)
    for (const kind of ['finish', 'prime', 'kom', 'kite'] as const) {
      for (const { at } of pieces(track.course, kind))
        for (const p of archPosts(track, at)) {
          occupied.push({
            prop: 'archPost',
            x: p.x,
            y: p.y,
            z: p.z,
            s: at,
            lateral: p.side * ARCH_POST.lateral,
            yaw: 0,
            hx: ARCH_POST.width / 2,
            hz: ARCH_POST.width / 2,
          });
        }
    }
  // Small street furniture remains outside the road even beside a nearby returning leg.
  const furniture = (
    prop: string,
    s: number,
    side: number,
    lateral: number,
    hx: number,
    hz: number,
  ) => {
    const p = place(prop, s, side, lateral);
    if (prop === 'crowdBarrier') {
      // The kit runs along local +z, from 0 to 5 actor meters.
      const h = toWorld(track, p.s, 0).heading;
      const yaw = Math.atan2(Math.sin(h), -Math.cos(h));
      const length = 5 * actorScale;
      Object.assign(p, { yaw });
      const box = {
        ...p,
        x: p.x + (Math.sin(yaw) * length) / 2,
        z: p.z + (Math.cos(yaw) * length) / 2,
        hx: 0.35 * actorScale,
        hz: length / 2 + 0.07 * actorScale,
      };
      if (roadClear(track, box, 0.1) && (!city || reserveStreet(box, occupied))) placements.push(p);
      return;
    }
    const box = { ...p, hx, hz };
    if (
      roadClear(track, box, 0.3) &&
      (city
        ? sidewalkContains(track, box) && reserveStreet(box, occupied)
        : buildings.every((b) => !boxesOverlap(box, b)))
    )
      placements.push(p);
  };
  for (let s = 20; s < track.length; s += city ? 48 : airport ? 150 : 42) {
    if (!clearCorner(s, 1)) continue;
    if (city || campus)
      for (const side of [-1, 1])
        furniture('lampPost', s, side, 6.5, 0.35 * actorScale, 0.35 * actorScale);
    if (clearCorner(s + 12, 3))
      for (const side of city || airport ? [1] : [-1, 1])
        furniture('yardTree', s + 12, side, city ? 6.8 : 11, city ? 0.8 : 3, city ? 0.8 : 3);
  }
  if (campus)
    for (const building of buildings)
      furniture('officeParking', building.s, Math.sign(building.lateral), 19, 15, 4);
  const finish = wrap(pieces(track.course, 'finish')[0]!.at);
  const crowd = registeredLook(track.course.id)?.crowd;
  for (let s = 0; s < track.length; s += 5 * actorScale + (city ? 0.4 : 0)) {
    const corner = corners.find((c) => distance(s, c.gameM) < 20);
    const bend = city ? bends.find((c) => distance(s, c.s) < 10) : undefined;
    for (const side of [-1, 1]) {
      const outside = corner ? -Math.sign(corner.turnDeg) : bend ? -Math.sign(bend.curvature) : 0;
      if (
        crowd
          ? inFinishCrowd(track.length, finish, s, crowd)
          : distance(s, finish) < 65 || side === outside
      )
        furniture('crowdBarrier', s, side, 4.5, 2.5, 0.45);
    }
  }
  // The building kit supplies preferred along-facade stations and honest full-size footprints.
  // Place on the actual apron, then reserve against every earlier prop. No room means no prop.
  if (city)
    for (const building of buildings) {
      for (const r of furnitureOf(building.prop, buildingSeed(building.s))) {
        const x = (r.x0 + r.x1) / 2;
        const side = Math.sign(building.lateral);
        const s = wrap(building.s - side * x);
        const prop =
          r.kind === 'bench'
            ? 'streetBench'
            : r.kind === 'planter'
              ? 'streetPlanter'
              : 'parkedBikes';
        const hx = (r.x1 - r.x0) / 2,
          hz = (r.z1 - r.z0) / 2;
        for (const lateral of [6.1, 5.5, 6.7]) {
          const p = place(prop, s, side, lateral);
          const box = { ...p, hx, hz };
          if (!sidewalkContains(track, box) || !reserveStreet(box, occupied)) continue;
          placements.push(p);
          break;
        }
      }
    }
  // buildProps already draws the finish arch at the course's finish piece.
  return { buildings, placements };
}

/** An inside apron stops before the turn center. Nearby returning legs also bound its reach. */
export function sidewalkOuter(track: Track, s: number, side: number): number {
  const p = toWorld(track, s, 0);
  const sample = track.samples[Math.min(track.samples.length - 1, Math.round(s / track.step))]!;
  const edge = edgeAt(track, s, side);
  const width =
    track.course.id === 'nevada-city' &&
    !inFinishCrowd(track.length, pieces(track.course, 'finish')[0]!.at, s, {
      beforeM: track.length * 0.14,
      afterM: track.length * 0.14,
    })
      ? 0.75
      : 4.5;
  const cap =
    side * sample.curvature > 0
      ? Math.min(edge + width, Math.max(edge, 0.75 / Math.abs(sample.curvature)))
      : edge + width;
  // Broad phase once per station, not once per 25 cm of apron. Most road segments
  // cannot approach an 8 m apron; only these nearby returning segments need projections.
  const reach = cap + maximumEdge(track) + 0.1;
  const nearby = track.samples.flatMap((a, i) => {
    const b = track.samples[i + 1];
    if (!b) return [];
    const d = Math.abs(a.s - s);
    if (
      Math.min(d, track.length - d) < 20 ||
      Math.min(a.x, b.x) > p.x + reach ||
      Math.max(a.x, b.x) < p.x - reach ||
      Math.min(a.z, b.z) > p.z + reach ||
      Math.max(a.z, b.z) < p.z - reach
    )
      return [];
    return [{ a, b }];
  });
  let out = edge;
  for (let lateral = edge + 0.25; lateral <= cap; lateral += 0.25) {
    const x = p.x + side * lateral * Math.cos(p.heading),
      z = p.z + side * lateral * Math.sin(p.heading);
    const blocked = nearby.some(({ a, b }) => {
      const dx = b.x - a.x,
        dz = b.z - a.z;
      const t = Math.max(
        0,
        Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1)),
      );
      return (
        Math.hypot(x - a.x - t * dx, z - a.z - t * dz) <
        Math.max(
          edgeAt(track, a.s, -1),
          edgeAt(track, a.s, 1),
          edgeAt(track, b.s, -1),
          edgeAt(track, b.s, 1),
        ) +
          0.1
      );
    });
    if (blocked) break;
    out = lateral;
  }
  return out;
}
