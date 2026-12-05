/**
 * Bunch-radar maths. The radar is a vertical lane at the right edge, front of the race UP.
 * Positions are percent down the lane (`y`); inside the layout everything is worked in `at`,
 * percent up from the bottom, so "further ahead" is simply "larger".
 */
import type { RaceGroup, SituationRider } from '../../game/situation';
import { TUNING } from '../../sim';

/** The player sits here, in percent down the lane: more room ahead than behind. */
export const YOU_Y = 62;
const YOU_AT = 100 - YOU_Y;
/** Dots keep this far (percent) from either end of the lane. */
export const EDGE = 3;
/** Gap time over which the lane's scale bends: offset = half × (1 − exp(−|t| / SCALE_S)). */
export const SCALE_S = 2.5;
const AHEAD_HALF = 100 - EDGE - YOU_AT;
const BEHIND_HALF = YOU_AT - EDGE;

/** Signed offset for a time gap, compressed so the bunch spreads and far groups still fit. */
export function gapOffset(t: number, half: number): number {
  if (!Number.isFinite(t)) return 0;
  return Math.sign(t) * (1 - Math.exp(-Math.abs(t) / SCALE_S)) * half;
}

/** Time gap (+ ahead, − behind) → percent up from the bottom of the lane. */
function gapToAt(t: number): number {
  return t >= 0 ? YOU_AT + gapOffset(t, AHEAD_HALF) : YOU_AT + gapOffset(t, BEHIND_HALF);
}

/** Time gap (+ ahead, − behind) → percent down the lane: ahead is toward the top. */
export function gapToY(t: number): number {
  return 100 - gapToAt(t);
}

/** On your wheel: close enough along the road to be in your draft, so drawn against you. */
export function onWheel(youS: number | undefined, s: number | undefined): boolean {
  return youS !== undefined && s !== undefined && Math.abs(s - youS) <= TUNING.draft.maxGap;
}

export interface DotPlacement {
  readonly kit: number;
  readonly isPlayer: boolean;
  /** Group anchor, percent down the lane. */
  readonly y: number;
  /** Offset from the anchor along the lane in dot pitches (a pixel pitch set in CSS), + down. */
  readonly k: number;
  /** Column across the lane in zig-zag widths (a pixel width set in CSS): 0 is the centre. */
  readonly c: number;
  readonly rivet: boolean;
  readonly windUp: boolean;
  /** A rival alone in their group: drawn bigger, since there is no pill around them. */
  readonly lone: boolean;
}

export interface GroupPlacement {
  readonly y: number;
  /** Offset of the group's centre from its anchor, in pitches, + down. */
  readonly k: number;
  readonly size: number;
  /** Length of the cluster from its first dot to its last, in pitches. */
  readonly span: number;
  /** A pill fits round it: two or more riders together. Your own group only when all are on your wheel. */
  readonly pill: boolean;
  readonly own: boolean;
}

/** Ticks at ±5 s and ±10 s. */
export const TICKS = [-10, -5, 5, 10] as const;
/** Clear space between two clusters, centre to centre, in dot pitches. */
export const CLEAR = 1.5;
/** A group this size or bigger is drawn two-abreast, zig-zag, at half the height. */
export const ZIGZAG_FROM = 3;
/**
 * When one side of the lane cannot hold its clusters at full size (twenty riders on a phone's short
 * rail): the clusters first close up to this share of their length, then the space between them
 * to this many pitches, and only then do the clusters close up further.
 */
export const TIGHT = { cluster: 0.5, clear: 0.75 } as const;

/** How the clusters of one side are drawn so that they fit in `room`: their length scale and the space between. */
export function squeeze(
  room: number,
  wanted: number,
  clusters: number,
  pitch: number,
): { scale: number; clear: number } {
  const need = (scale: number, clear: number): number => wanted * scale + clusters * clear * pitch;
  if (clusters === 0 || need(1, CLEAR) <= room) return { scale: 1, clear: CLEAR };
  if (need(TIGHT.cluster, CLEAR) <= room) {
    return { scale: (room - clusters * CLEAR * pitch) / wanted, clear: CLEAR };
  }
  if (need(TIGHT.cluster, TIGHT.clear) <= room) {
    return {
      scale: TIGHT.cluster,
      clear: (room - wanted * TIGHT.cluster) / (clusters * pitch),
    };
  }
  const left = Math.max(0, room - clusters * TIGHT.clear * pitch);
  return { scale: wanted > 0 ? Math.min(TIGHT.cluster, left / wanted) : 1, clear: TIGHT.clear };
}

/** Sizes along the lane in percent of its height (pixel size / lane height). */
export interface LayoutOptions {
  /** One dot pitch. */
  readonly pitch: number;
  /** Just the ref's striped box, which must stay inside the lane. */
  readonly motoBox: number;
  /** The ref's gap, and every rider's gap, to place the ref among the dots. */
  readonly motoGap?: number;
  readonly riders?: readonly {
    readonly kit: number;
    readonly gap: number;
    /** Metres along the road: with it, a rider inside the draft range is drawn on your wheel. */
    readonly s?: number;
  }[];
}

export interface RadarLayout {
  readonly dots: readonly DotPlacement[];
  readonly groups: readonly GroupPlacement[];
  readonly motoY: number;
}

interface Slot {
  /** Where the group wants to anchor, in the side's outward coordinate (true time gap). */
  readonly at: number;
  /** How far its dots reach outward from the anchor. */
  readonly extent: number;
}

/**
 * Groups keep their true position. Going outward from you, a group is nudged FURTHER out
 * only if its cluster would come closer than `clear` pitches to the one before it, and it is
 * pulled in only as far as keeps its last dot, and the clusters beyond it, on the lane.
 */
function spreadOut(
  slots: readonly Slot[],
  start: number,
  pitch: number,
  clear: number = CLEAR,
): number[] {
  // The outermost dot's centre stays a half dot inside the lane edge.
  const limit = 100 - pitch / 2;
  const pos: number[] = [];
  // What the clusters still to come need past this one: it is never placed so far out that they fall off.
  const after: number[] = slots.map(() => 0);
  for (let i = slots.length - 2; i >= 0; i--) {
    after[i] = (after[i + 1] as number) + clear * pitch + (slots[i + 1] as Slot).extent;
  }
  let end = start;
  slots.forEach((s, i) => {
    const floor = end + clear * pitch;
    const p = Math.max(
      floor,
      Math.min(Math.max(s.at, floor), limit - s.extent - (after[i] as number)),
    );
    pos.push(p);
    end = p + s.extent;
  });
  return pos;
}

/** Find the ref among the drawn riders, interpolating its gap between the ones either side. */
function motoPosition(
  gap: number,
  box: number,
  riders: LayoutOptions['riders'],
  dots: readonly DotPlacement[],
  pitch: number,
): number {
  const knots: { t: number; at: number }[] = [];
  for (const r of riders ?? []) {
    const d = dots.find((dot) => dot.kit === r.kit);
    if (d && Number.isFinite(r.gap)) knots.push({ t: r.gap, at: 100 - (d.y + d.k * pitch) });
  }
  const clamp = (a: number): number => Math.min(100 - box / 2, Math.max(box / 2, a));
  if (knots.length === 0 || !Number.isFinite(gap)) return 100 - clamp(gapToAt(gap));
  knots.sort((a, b) => a.t - b.t || a.at - b.at);
  const first = knots[0] as { t: number; at: number };
  const last = knots[knots.length - 1] as { t: number; at: number };
  if (gap <= first.t) return 100 - clamp(first.at + gapToAt(gap) - gapToAt(first.t));
  if (gap >= last.t) return 100 - clamp(last.at + gapToAt(gap) - gapToAt(last.t));
  let i = 0;
  while (i + 1 < knots.length && (knots[i + 1] as { t: number }).t <= gap) i++;
  const a = knots[i] as { t: number; at: number };
  const b = knots[i + 1] as { t: number; at: number };
  return 100 - clamp(a.at + ((b.at - a.at) * (gap - a.t)) / (b.t - a.t));
}

export function layoutRadar(groups: readonly RaceGroup[], opts: LayoutOptions): RadarLayout {
  const none: RadarLayout = {
    dots: [],
    groups: [],
    motoY: gapToY(opts.motoGap ?? 0),
  };
  const mine = groups.findIndex((g) => g.hasPlayer);
  const own = groups[mine];
  if (!own) return none;
  const pitch = opts.pitch;
  /** Spacing between neighbours inside a cluster, as a share of a pitch: zig-zag halves it. */
  const share = (g: RaceGroup): number => (g.size >= ZIGZAG_FROM ? 0.5 : 1);

  const dots: DotPlacement[] = [];
  const placed: GroupPlacement[] = [];
  const push = (g: RaceGroup, y: number, place: (i: number) => { k: number; c: number }): void => {
    g.riders.forEach((r, i) => {
      const { k, c } = place(i);
      dots.push({
        kit: r.kit,
        isPlayer: r.isPlayer,
        y,
        k,
        c,
        rivet: r.effort === 'rivet',
        windUp: r.windUp,
        lone: g.size === 1 && !r.isPlayer,
      });
    });
  };

  const ahead: number[] = [];
  for (let j = mine - 1; j >= 0; j--) ahead.push(j);
  const behind: number[] = [];
  for (let j = mine + 1; j < groups.length; j++) behind.push(j);
  const reach = (j: number): number => {
    const g = groups[j] as RaceGroup;
    return (g.size - 1) * share(g) * pitch;
  };
  /** Lane the groups on one side need past your own group, so they are never pushed off it. */
  const reserve = (side: readonly number[]): number =>
    side.reduce((sum, j) => sum + CLEAR * pitch + reach(j), 0);
  /** The least they can do with, closed up as far as they go (`TIGHT`). */
  const reserveTight = (side: readonly number[]): number =>
    side.reduce((sum, j) => sum + TIGHT.clear * pitch + reach(j) * TIGHT.cluster, 0);
  /**
   * The lane your own group may take on one side: what the other groups leave at full size, or, when
   * that is less than your group needs to stand a step apart, what they leave closed up.
   */
  const ownRoom = (half: number, side: readonly number[], count: number): number => {
    const full = half - reserve(side);
    const needed = count * ownShare * pitch;
    return full >= needed ? full : Math.max(full, Math.min(needed, half - reserveTight(side)));
  };

  // Your group: you are fixed. Every rider stands at their real gap on the lane's scale, but
  // never closer than one step (a dot pitch, half of one in a zig-zag) to the one before, and
  // only a rider inside the draft range is drawn on a wheel; the rest keep CLEAR pitches off.
  const p = Math.max(
    0,
    own.riders.findIndex((r) => r.isPlayer),
  );
  const ownShare = share(own);
  const known = new Map((opts.riders ?? []).map((r) => [r.kit, r]));
  const youS = known.get((own.riders[p] as SituationRider).kit)?.s;
  /**
   * Distance outward from you, in `at` units, of the rider at index `i`, after `prev`: `step` past
   * the rider before at the least, and never so far out that the `after` riders still to come
   * (a step each) would not fit in `room`.
   */
  const outward = (i: number, prev: number, room: number, step: number, after: number): number => {
    const r = known.get((own.riders[i] as SituationRider).kit);
    const floor = prev + step;
    if (!r || !Number.isFinite(r.gap)) return floor;
    if (onWheel(youS, r.s)) return floor;
    const real = Math.abs(gapToAt(r.gap) - YOU_AT);
    return Math.max(floor, Math.min(Math.max(real, CLEAR * pitch), room - after * step));
  };
  // Offsets along the lane in `at` units, + down, so ahead of you is negative.
  const offset: number[] = own.riders.map(() => 0);
  const lay = (dir: 1 | -1, room: number): void => {
    const count = dir === 1 ? p : own.size - 1 - p;
    if (count === 0) return;
    // A big bunch on a short lane (twenty riders, a phone on its side): the steps close up so the
    // last rider is still on the lane.
    const step = Math.min(ownShare * pitch, Math.max(0, room) / count);
    let prev = 0;
    let placed = 0;
    for (let i = p - dir; i >= 0 && i < own.size; i -= dir) {
      placed++;
      prev = outward(i, prev, room, step, count - placed);
      offset[i] = -dir * prev;
    }
  };
  lay(1, ownRoom(100 - pitch / 2 - YOU_AT, ahead, p));
  lay(-1, ownRoom(YOU_AT - pitch / 2, behind, own.size - 1 - p));
  push(own, YOU_Y, (i) => {
    const d = Math.abs(i - p);
    // Zig-zag: you stay in the middle, neighbours alternate right, left, right...
    const c = own.size >= ZIGZAG_FROM && d > 0 ? (d % 2 === 1 ? 1 : -1) : 0;
    return { k: (offset[i] as number) / pitch, c };
  });
  const ownReachAhead = -Math.min(...offset);
  const ownReachBehind = Math.max(...offset);
  placed[mine] = {
    y: YOU_Y,
    k: (ownReachBehind - ownReachAhead) / 2 / pitch,
    size: own.size,
    span: (ownReachBehind + ownReachAhead) / pitch,
    pill:
      own.size >= 2 && own.riders.every((r, i) => i === p || onWheel(youS, known.get(r.kit)?.s)),
    own: true,
  };
  const ownFront = YOU_AT + ownReachAhead;
  const ownBack = YOU_AT - ownReachBehind;

  // A non-finite gap has no true place: it just takes the next free one.
  const wantAhead = (j: number): number => {
    const g = (groups[j] as RaceGroup).gap;
    return Number.isFinite(g) ? gapToAt(g) : -Infinity;
  };
  const wantBehind = (j: number): number => {
    const g = (groups[j] as RaceGroup).gap;
    return Number.isFinite(g) ? 100 - gapToAt(g) : -Infinity;
  };
  const side = (g: RaceGroup, d: number): number =>
    g.size >= ZIGZAG_FROM ? (d % 2 === 0 ? -0.5 : 0.5) : 0;

  // The outermost dot's centre stays a half dot inside the lane edge.
  const limit = 100 - pitch / 2;
  const fit = (side: readonly number[], start: number): { scale: number; clear: number } =>
    squeeze(
      limit - start,
      side.reduce((sum, j) => sum + reach(j), 0),
      side.length,
      pitch,
    );

  const up = fit(ahead, ownFront);
  const aheadAt = spreadOut(
    ahead.map((j) => ({ at: wantAhead(j), extent: reach(j) * up.scale })),
    ownFront,
    pitch,
    up.clear,
  );
  ahead.forEach((j, n) => {
    const g = groups[j] as RaceGroup;
    const at = aheadAt[n] as number;
    const s = share(g) * up.scale;
    // Anchored on the rider nearest you (the rear); the rest stand further up the lane.
    push(g, 100 - at, (i) => ({ k: -(g.size - 1 - i) * s, c: side(g, g.size - 1 - i) }));
    placed[j] = {
      y: 100 - at,
      k: (-(g.size - 1) / 2) * s,
      size: g.size,
      span: (g.size - 1) * s,
      pill: g.size >= 2,
      own: false,
    };
  });

  const down = fit(behind, 100 - ownBack);
  const behindU = spreadOut(
    behind.map((j) => ({ at: wantBehind(j), extent: reach(j) * down.scale })),
    100 - ownBack,
    pitch,
    down.clear,
  );
  behind.forEach((j, n) => {
    const g = groups[j] as RaceGroup;
    const at = 100 - (behindU[n] as number);
    const s = share(g) * down.scale;
    // Anchored on the front rider; the rest trail below.
    push(g, 100 - at, (i) => ({ k: i * s, c: side(g, i) }));
    placed[j] = {
      y: 100 - at,
      k: ((g.size - 1) / 2) * s,
      size: g.size,
      span: (g.size - 1) * s,
      pill: g.size >= 2,
      own: false,
    };
  });

  const motoY = motoPosition(opts.motoGap ?? 0, opts.motoBox, opts.riders, dots, pitch);
  return { dots, groups: placed, motoY };
}
