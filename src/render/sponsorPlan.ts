import { paintAt, setbackAt } from './widthPlacement';
import { pieces, type CourseDefinition } from '../track/course';
import { toWorld } from '../track/query';
import type { Roster } from '../track/courses/sponsors';
import type { Track } from '../track/types';
import { faceOf } from './sponsorLook';
import {
  atlasLayout,
  type AtlasLayout,
  BANNER_ASPECT,
  FACE_ASPECT,
  partnerAspect,
  TILE_ASPECT,
  type RowKey,
} from './sponsorAtlas';
import { distanceTo, obstaclesOf, type Obstacle } from './keepOut';
import { PERSON_SCALE } from './personBody';
import { SIZES } from './vehicles';
import type { Footprint, Placement, Strip } from './roadside';
import type { PlannedTree } from './treePlan';

/*
 * Where the sponsors' names go, as data. Nothing here draws. Every sign is a few faces (a lettered
 * strip of the sponsor atlas, standing somewhere in the world) and, for a free-standing board, the
 * posts under it. The rules that pick whose name goes where are plain functions of the course and
 * the roster, so the picture is the same every race:
 *   the presenter on the start and the finish; the sponsors rotating, in lap order, over the primes,
 *   the summit and the kite; the partners, in lap order, over the feed zone's boards and the
 *   roadside boards.
 * The course itself is never touched: the lines are laid over what it says, from the roster.
 */

/** One lettered face: its middle, the way its width runs on the ground (a unit vector, so its front looks along (-az, ax)), and its size, metres. */
export interface Quad {
  readonly row: RowKey;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly ax: number;
  readonly az: number;
  readonly width: number;
  readonly height: number;
}

/** A square post from `y0` to `y1`. */
export interface Post {
  readonly x: number;
  readonly z: number;
  readonly y0: number;
  readonly y1: number;
  readonly size: number;
}

export type SignKind = 'barrier' | 'gantry' | 'arch' | 'feed' | 'roadside' | 'van';

export interface Sign {
  readonly kind: SignKind;
  /** Where it stands (for a long thing, its middle) and the lap distance there. */
  readonly at: { readonly x: number; readonly z: number; readonly s: number };
  readonly quads: readonly Quad[];
  readonly posts: readonly Post[];
}

/** The one parked van: where its wheels stand, and the turn that points its nose (+x) along the road. */
export interface Van {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
}

export interface SignPlan {
  readonly signs: readonly Sign[];
  readonly van: Van | null;
}

export interface PlanInput {
  readonly track: Track;
  readonly roster: Roster;
  readonly placements: readonly Placement[];
  readonly strips: readonly Strip[];
  readonly footprints: readonly Footprint[];
  readonly roadGaps: readonly {
    readonly side: -1 | 1;
    readonly from: number;
    readonly to: number;
  }[];
  readonly trees: readonly PlannedTree[];
  /** The height of the ground drawn at (x, z). */
  readonly groundAt: (x: number, z: number) => number;
}

type V2 = readonly [number, number];

// ---------------------------------------------------------------------------------------------
// Whose name goes where

/** A structure of the course that carries a sponsor line, and the atlas row of the line. */
export interface ArchLine {
  readonly kind: 'prime' | 'kom' | 'kite' | 'finish';
  readonly at: number;
  readonly row: RowKey;
}

/**
 * The line under each arch across the road: the presenter under the finish, and the sponsors
 * in turn, in lap order, under the primes, the summit and the kite (the first sponsor first).
 */
export function archLines(course: CourseDefinition, roster: Roster): ArchLine[] {
  const n = roster.sponsors.length;
  const rotating = [
    ...pieces(course, 'prime').map((p) => ({ kind: 'prime' as const, at: p.at })),
    ...pieces(course, 'kom').map((p) => ({ kind: 'kom' as const, at: p.at })),
    ...pieces(course, 'kite').map((p) => ({ kind: 'kite' as const, at: p.at })),
  ].sort((a, b) => a.at - b.at);
  const lines: ArchLine[] = rotating.flatMap((a, i) =>
    n === 0 ? [] : [{ ...a, row: `by${i % n}` as RowKey }],
  );
  for (const f of pieces(course, 'finish')) {
    lines.push({ kind: 'finish', at: f.at, row: 'byPresenter' });
  }
  return lines.sort((a, b) => a.at - b.at);
}

/** The sponsor line under a surprise prime's banner, put up at `at`: a sponsor by where it falls, so a race sees the same one every time. */
export function surpriseLine(roster: Roster, at: number): RowKey | null {
  const n = roster.sponsors.length;
  return n === 0 ? null : (`by${Math.floor(at / 10) % n}` as RowKey);
}

/** The strip of the `i`th partner under a feed zone board: its own thin tile in the club's look, else the partner's strip. */
const feedRow = (roster: Roster, i: number): RowKey =>
  roster.brand ? `feed${i % Math.max(1, roster.partners.length)}` : partnerRow(roster, i);

/** The partner of the `i`th partner board of the lap, counted in lap order. */
const partnerRow = (roster: Roster, i: number): RowKey =>
  `partner${i % Math.max(1, roster.partners.length)}`;

// ---------------------------------------------------------------------------------------------
// Faces

/** A face at (x, y, z) whose front looks along `n` (a unit vector on the ground). */
function face(
  row: RowKey,
  x: number,
  y: number,
  z: number,
  n: V2,
  width: number,
  height: number,
): Quad {
  return { row, x, y, z, ax: n[1], az: -n[0], width, height };
}

/** The unit vector pointing back down the road, toward the riders who are coming. */
const backAlong = (heading: number): V2 => [-Math.sin(heading), Math.cos(heading)];

/** A post-and-board sign: the two strips of the front (top and bottom), the plain back, two posts behind. */
const BOARD = { width: 4.4, height: 1.1, post: 0.16, clearance: 2.15 } as const;

/**
 * The faces and posts of a board at (x, z) looking along `n`. The posts stand on `foot(x, z)`; the board's
 * lower edge is `clearance` above the highest of their feet.
 */
function board(
  at: { x: number; z: number },
  n: V2,
  roster: Roster,
  bottom: RowKey,
  foot: (x: number, z: number) => number,
  clearance: number,
  /** How far each post stands from the middle, across the board's face. */
  spread: number = BOARD.width / 2 - 0.5,
): { quads: Quad[]; posts: Post[] } {
  const { width, post } = BOARD;
  // The club's look: the presenter's strip (0.55 m) over a tile four to one; the plain one, two strips of a half each.
  const styled = roster.brand !== undefined;
  const top: RowKey = 'presenter';
  const topHeight = BOARD.height / 2;
  const bottomHeight = styled ? width / TILE_ASPECT : BOARD.height / 2;
  const height = topHeight + bottomHeight;
  const across: V2 = [n[1], -n[0]];
  const spots = [-1, 1].map((k): V2 => [
    at.x + across[0] * k * spread - n[0] * 0.12,
    at.z + across[1] * k * spread - n[1] * 0.12,
  ]);
  const feet = spots.map(([x, z]) => foot(x, z));
  const lift = Math.max(...feet) + clearance;
  const y = lift + height / 2;
  const quads = [
    face(top, at.x, lift + bottomHeight + topHeight / 2, at.z, n, width, topHeight),
    face(bottom, at.x, lift + bottomHeight / 2, at.z, n, width, bottomHeight),
    // The back is a plain ink board, a hair behind the front, looking the other way.
    face('back', at.x - n[0] * 0.04, y, at.z - n[1] * 0.04, [-n[0], -n[1]], width, height),
  ];
  const posts = spots.map(([x, z], i): Post => ({
    x,
    z,
    y0: feet[i] as number,
    y1: lift + 0.2,
    size: post,
  }));
  return { quads, posts };
}

// ---------------------------------------------------------------------------------------------
// What a free-standing sign must keep clear of

const CELL = 32;

interface Blocker {
  readonly x: number;
  readonly z: number;
  /** How far its body reaches from (x, z). */
  readonly reach: number;
  readonly hits: (x: number, z: number, r: number) => boolean;
}

/**
 * "Is the disc of radius `r` at (x, z) clear of everything the lap already has": the boxes of
 * the placed things and every lane, each placed thing's own spot, the trees, the cups, the feed zone's
 * boards, and the discs the roadside plan keeps free (a bridge's reach, a gate's apron).
 */
function clearOf(input: PlanInput): (x: number, z: number, r: number) => boolean {
  const { track } = input;
  const blockers: Blocker[] = [];
  const add = (b: Blocker): void => void blockers.push(b);
  const point = (x: number, z: number, extra = 0): void =>
    add({ x, z, reach: extra, hits: (px, pz, r) => Math.hypot(px - x, pz - z) < r + extra });
  for (const o of obstaclesOf(track, input.placements, input.strips)) {
    add({
      x: o.x,
      z: o.z,
      reach: Math.hypot(o.hx, o.hz),
      hits: (px, pz, r) => distanceTo(o as Obstacle, px, pz) < r,
    });
  }
  for (const p of input.placements) point(p.x, p.z);
  for (const t of input.trees) point(t.x, t.z);
  for (const f of input.footprints) point(f.x, f.z, f.r);
  for (const c of pieces(track.course, 'cup')) {
    const p = toWorld(track, c.at, c.d);
    point(p.x, p.z, 1.5);
  }
  for (const feed of pieces(track.course, 'feed')) {
    for (const s of [feed.handUp - 90, feed.handUp + 70]) {
      const p = toWorld(track, s, setbackAt(track, s, 5.6));
      point(p.x, p.z, 1.5);
    }
  }
  const grid = new Map<number, Blocker[]>();
  const key = (i: number, j: number): number => i * 100003 + j;
  for (const b of blockers) {
    const r = b.reach + 6;
    for (let i = Math.floor((b.x - r) / CELL); i <= Math.floor((b.x + r) / CELL); i++) {
      for (let j = Math.floor((b.z - r) / CELL); j <= Math.floor((b.z + r) / CELL); j++) {
        const list = grid.get(key(i, j));
        if (list) list.push(b);
        else grid.set(key(i, j), [b]);
      }
    }
  }
  return (x, z, r) =>
    !(grid.get(key(Math.floor(x / CELL), Math.floor(z / CELL))) ?? []).some((b) => b.hits(x, z, r));
}

// ---------------------------------------------------------------------------------------------
// The signs

const S = PERSON_SCALE;

/**
 * The crowd barriers carry boards: the three sponsors in turn on the downtown barriers (three a side, on the
 * stretch before the gantry: the title's side-on shot stands past it, and none is cut by its frame), and the presenter
 * and partners on the finish straight (three a side: a presenter board to every two partners, so all eight show).
 */
function barrierSigns(input: PlanInput, firstPartner: number): Sign[] {
  const { track, roster, placements } = input;
  const anchors = [
    ...placements
      .filter((p) => p.prop === 'startGantry')
      .map((p) => ({ s: p.s, per: 3, town: true, to: -6 })),
    ...pieces(track.course, 'finish').map((f) => ({ s: f.at, per: 3, town: false, to: 30 })),
  ].sort((a, b) => a.s - b.s);
  const barriers = placements.filter((p) => p.prop === 'crowdBarrier');
  const n = roster.sponsors.length;
  const out: Sign[] = [];
  let partnerAt = 0;
  for (const anchor of anchors) {
    // Evenly spread along each side, then taken in order down the road.
    const picks = ([1, -1] as const)
      .flatMap((side) => {
        const near = barriers
          .filter(
            (p) =>
              Math.sign(p.lateral) === side && p.s >= anchor.s - 70 && p.s <= anchor.s + anchor.to,
          )
          .sort((a, b) => a.s - b.s);
        return Array.from(
          { length: Math.min(anchor.per, near.length) },
          (_, k) => near[Math.floor(((k + 0.5) * near.length) / anchor.per)] as Placement,
        );
      })
      .sort((a, b) => a.s - b.s);
    picks.forEach((p, i) => {
      // Downtown, the sponsors in turn; on the finish straight, a presenter board to two partners.
      const row: RowKey = anchor.town
        ? n === 0
          ? 'presenter'
          : `sponsor${i % n}`
        : i % 3 === 0 || roster.partners.length === 0
          ? 'presenter'
          : partnerRow(roster, firstPartner + partnerAt++);
      const along: V2 = [Math.sin(p.yaw), Math.cos(p.yaw)];
      const across: V2 = [Math.cos(p.yaw), -Math.sin(p.yaw)];
      const road = toWorld(track, p.s, 0);
      const sign = (road.x - p.x) * across[0] + (road.z - p.z) * across[1] >= 0 ? 1 : -1;
      const nn: V2 = [across[0] * sign, across[1] * sign];
      // Off the barrier's banner (a hand thick) by more than the depth buffer can mistake, over most of its length.
      const off = 0.022 * S + 0.09;
      const x = p.x + along[0] * 2.5 * S + nn[0] * off;
      const z = p.z + along[1] * 2.5 * S + nn[1] * off;
      // A partner's board is its own shape (a tile four to one in the club's look, two side by side across the barrier), as tall as the others.
      const partner = row.startsWith('partner');
      const height = (4.7 * S) / FACE_ASPECT;
      const width = height * (partner ? partnerAspect(roster) : FACE_ASPECT);
      const copies = partner && roster.brand ? [-1, 1] : [0];
      out.push({
        kind: 'barrier',
        at: { x, z, s: p.s },
        quads: copies.map((k) => {
          const slide = k * (width / 2 + 0.04);
          return face(
            row,
            x + along[0] * slide,
            p.y + 0.46 * S,
            z + along[1] * slide,
            nn,
            width,
            height,
          );
        }),
        posts: [],
      });
    });
  }
  return out;
}

/**
 * The presenter on a board standing on the start gantry's truss, on both faces: it stands on the white board
 * (which tops out at 7.5 m) on two short posts, so the bunting and the board's own lettering stay clear.
 */
function gantrySigns(input: PlanInput): Sign[] {
  return input.placements
    .filter((p) => p.prop === 'startGantry')
    .map((g) => {
      const along: V2 = [Math.sin(g.yaw), Math.cos(g.yaw)];
      const across: V2 = [Math.cos(g.yaw), -Math.sin(g.yaw)];
      const width = 7.6;
      const height = width / FACE_ASPECT;
      const base = g.y + 7.5;
      const y = base + height / 2;
      const at = (d: number): V2 => [g.x + along[0] * d, g.z + along[1] * d];
      // A hand and a bit off the gantry's plane each way, so neither face fights the other.
      const [fx, fz] = at(0.09);
      const [bx, bz] = at(-0.09);
      return {
        kind: 'gantry' as const,
        at: { x: g.x, z: g.z, s: g.s },
        quads: [
          face('gantry', fx, y, fz, along, width, height),
          face('gantry', bx, y, bz, [-along[0], -along[1]], width, height),
        ],
        posts: [-1, 1].map((k): Post => ({
          x: g.x + across[0] * k * 3.2,
          z: g.z + across[1] * k * 3.2,
          y0: base - 0.05,
          y1: base + 0.1,
          size: 0.12,
        })),
      };
    });
}

/**
 * The strip under an arch's own board (9.5 m wide, its lower edge 4.45 m up): both faces, a hair clear of the board's.
 * The plain look has a thin strip (8.8 m by 0.55 m); in the club's look a sponsor's tile is 1.05 m high (70% of the
 * board's 1.5 m), as wide as its shape needs, hung centered under it.
 */
export function archFaces(track: Track, at: number, row: RowKey, layout: AtlasLayout): Quad[] {
  const p = toWorld(track, at, paintAt(track, at, 0));
  const n = backAlong(p.heading);
  const strip = layout.rows.find((r) => r.key === row);
  const tall = strip?.style === 'tile' || strip?.style === 'name';
  const height = tall ? 1.05 : 8.8 / BANNER_ASPECT;
  const width = tall && strip ? (height * strip.width) / strip.height : 8.8;
  const y = p.y + 4.42 - height / 2;
  return [
    face(row, p.x + n[0] * 0.13, y, p.z + n[1] * 0.13, n, width, height),
    face(row, p.x - n[0] * 0.13, y, p.z - n[1] * 0.13, [-n[0], -n[1]], width, height),
  ];
}

/** A "presented by" strip under each arch across the road (the kite has its own banner, which carries its own). */
function archSigns(input: PlanInput, layout: AtlasLayout): Sign[] {
  const { track, roster } = input;
  return archLines(track.course, roster)
    .filter((line) => line.kind !== 'kite')
    .map((line) => {
      const p = toWorld(track, line.at, 0);
      return {
        kind: 'arch' as const,
        at: { x: p.x, z: p.z, s: line.at },
        quads: archFaces(track, line.at, line.row, layout),
        posts: [],
      };
    });
}

/** The two boards of a feed zone each get a partner strip hung under them (the boards stand 90 m before the hand-up and 70 after). */
function feedSigns(input: PlanInput, firstPartner: number): { signs: Sign[]; used: number } {
  const { track, roster } = input;
  const signs: Sign[] = [];
  let i = firstPartner;
  // With no partners there is nothing to hang.
  for (const feed of roster.partners.length === 0 ? [] : pieces(track.course, 'feed')) {
    for (const s of [feed.handUp - 90, feed.handUp + 70]) {
      const p = toWorld(track, s, setbackAt(track, s, 5.6));
      const n = backAlong(p.heading);
      const { width, height } = faceOf('feed', TILE_ASPECT);
      signs.push({
        kind: 'feed',
        at: { x: p.x, z: p.z, s },
        quads: [
          face(
            feedRow(roster, i++),
            p.x + n[0] * 0.12,
            p.y + 1.4,
            p.z + n[1] * 0.12,
            n,
            width,
            // The plain look's half-width strip is eight to one: the same width, half as tall.
            roster.brand ? height : width / partnerAspect(roster),
          ),
        ],
        posts: [],
      });
    }
  }
  return { signs, used: i };
}

/** Boards in the verge a way before the summit and the kite: the presenter over a partner. */
function roadsideSigns(
  input: PlanInput,
  clear: (x: number, z: number, r: number) => boolean,
  firstPartner: number,
): Sign[] {
  const { track, roster } = input;
  const course = track.course;
  const anchors = [
    ...pieces(course, 'kom').map((p) => p.at),
    ...pieces(course, 'kite').map((p) => p.at),
  ].sort((a, b) => a - b);
  const out: Sign[] = [];
  // A board is the presenter over a partner: with no partners there are none.
  if (roster.partners.length === 0) return out;
  anchors.forEach((anchor, k) => {
    const spot = findSpot(input, clear, anchor, [1, -1], 3, { from: 30, to: 120 });
    if (!spot) return;
    const n = backAlong(spot.heading);
    // The posts go a hand into the ground, wherever each one stands.
    const { quads, posts } = board(
      spot,
      n,
      roster,
      partnerRow(roster, firstPartner + k),
      (x, z) => input.groundAt(x, z) - 0.1,
      BOARD.clearance,
    );
    out.push({ kind: 'roadside', at: { x: spot.x, z: spot.z, s: spot.s }, quads, posts });
  });
  return out;
}

interface Spot {
  readonly x: number;
  readonly z: number;
  readonly s: number;
  readonly ground: number;
  readonly heading: number;
}

/** Far enough out that a board's near post (it is 2.2 m wide each way) stands beyond the shoulder a rider can reach. */
const LATERALS = [8.6, 9.8, 11.4] as const;

/**
 * The first place a free-standing thing of radius `r` can stand, looking back from `anchor`: nearest
 * first, `back.from` to `back.to` metres before it, the sides in the order given, from the verge out.
 * Never on the road or the shoulder, never where the ground drops or climbs away from the road, never
 * on a side road's mouth or beside the bales, and clear of everything the lap has.
 */
function findSpot(
  input: PlanInput,
  clear: (x: number, z: number, r: number) => boolean,
  anchor: number,
  sides: readonly (-1 | 1)[],
  r: number,
  back: { from: number; to: number },
  laterals: readonly number[] = LATERALS,
): Spot | null {
  const { track, groundAt } = input;
  const bales = pieces(track.course, 'bales');
  for (let d = back.from; d <= back.to; d += 6) {
    const s = anchor - d;
    if (s < 0) continue;
    for (const side of sides) {
      if (input.roadGaps.some((g) => g.side === side && s > g.from - 10 && s < g.to + 10)) continue;
      if (bales.some((b) => b.side === side && s > b.from - 14 && s < b.to + 14)) continue;
      for (const lateral of laterals) {
        const p = toWorld(track, s, setbackAt(track, s, side * lateral));
        const ground = groundAt(p.x, p.z);
        if (Math.abs(ground - p.y) > 1.2 || !clear(p.x, p.z, r)) continue;
        return { x: p.x, z: p.z, s, ground, heading: p.heading };
      }
    }
  }
  return null;
}

/** One white van parked beside the road before the finish, with a board standing on its roof. */
function vanSign(
  input: PlanInput,
  clear: (x: number, z: number, r: number) => boolean,
): { sign: Sign; van: Van } | null {
  const { track, roster, groundAt } = input;
  const line = pieces(track.course, 'finish')[0];
  if (!line) return null;
  // The van is drawn at the riders' size (8 m long), so its ends and its middle each need room.
  const half = (SIZES.van.length / 2) * S - 0.8;
  const spot = findSpot(
    input,
    clear,
    line.at - 40,
    [-1, 1],
    3.6,
    { from: 30, to: 90 },
    [17, 19, 21],
  );
  if (!spot) return null;
  const ends = [-half, half].map((k) => ({
    x: spot.x + Math.sin(spot.heading) * k,
    z: spot.z - Math.cos(spot.heading) * k,
  }));
  if (ends.some((e) => !clear(e.x, e.z, 2.8) || Math.abs(groundAt(e.x, e.z) - spot.ground) > 0.5)) {
    return null;
  }
  const n = backAlong(spot.heading);
  const roof = SIZES.van.height * S;
  const { quads, posts } = board(
    spot,
    n,
    roster,
    roster.sponsors.length === 0 ? 'presenter' : roster.brand ? 'sponsorTile0' : 'sponsor0',
    () => spot.ground + roof,
    0.85,
    // The posts stand inside the roof's width (1.95 m at the riders' size).
    (SIZES.van.width * S) / 2 - 0.5,
  );
  return {
    sign: { kind: 'van', at: { x: spot.x, z: spot.z, s: spot.s }, quads, posts },
    van: { x: spot.x, y: spot.ground, z: spot.z, yaw: Math.PI / 2 - spot.heading },
  };
}

/** Every sponsor sign of a lap, from the roster and the lap's own plan. */
export function planSigns(input: PlanInput): SignPlan {
  const clear = clearOf(input);
  const layout = atlasLayout(input.roster);
  const feed = feedSigns(input, 0);
  const roadside = roadsideSigns(input, clear, feed.used);
  const parked = vanSign(input, clear);
  return {
    signs: [
      ...barrierSigns(input, feed.used + roadside.length),
      ...gantrySigns(input),
      ...archSigns(input, layout),
      ...feed.signs,
      ...roadside,
      ...(parked ? [parked.sign] : []),
    ],
    van: parked?.van ?? null,
  };
}
