/**
 * Bunch-radar maths. The radar is a vertical lane at the right edge, front of the race UP.
 * Positions are percent down the lane (`y`); inside the layout everything is worked in `at`,
 * percent up from the bottom, so "further ahead" is simply "larger".
 */
import type { NeighbourGap, RaceGroup, Situation, SituationRider } from '../../game/situation';
import { TUNING } from '../../sim';
import { formatSeconds } from './format';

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
}

export interface GroupPlacement {
  readonly y: number;
  /** Offset of the group's centre from its anchor, in pitches, + down. */
  readonly k: number;
  readonly size: number;
  readonly own: boolean;
}

export interface ChipSpot {
  /** Centre of the chip, percent down the lane. */
  readonly y: number;
  /** Anchored beside the far group because the stretch is too short for the chip. */
  readonly above: boolean;
}

/** Ticks at ±1 s and ±5 s. */
export const TICKS = [-5, -1, 1, 5] as const;
/** Clear space between two clusters, centre to centre, in dot pitches. */
export const CLEAR = 1.5;
/** A group this size or bigger is drawn two-abreast, zig-zag, at half the height. */
export const ZIGZAG_FROM = 3;

/** Sizes along the lane in percent of its height (pixel size / lane height). */
export interface LayoutOptions {
  /** One dot pitch. */
  readonly pitch: number;
  readonly chipH: number;
  /** Just the ref's striped box, which must stay inside the lane. */
  readonly motoBox: number;
  readonly tickH: number;
  readonly countH: number;
  /** The ref's gap, and every rider's gap, to place the ref among the dots. */
  readonly motoGap?: number;
  readonly riders?: readonly {
    readonly kit: number;
    readonly gap: number;
    /** Metres along the road: with it, a rider inside the draft range is drawn on your wheel. */
    readonly s?: number;
  }[];
  /** Which neighbours have a chip to place. */
  readonly chips?: { readonly ahead: boolean; readonly behind: boolean };
}

export interface RadarLayout {
  readonly dots: readonly DotPlacement[];
  readonly groups: readonly GroupPlacement[];
  readonly chipAhead: ChipSpot | null;
  readonly chipBehind: ChipSpot | null;
  readonly motoY: number;
  /** Per TICKS entry: its label would sit under a group's count. */
  readonly tickHidden: readonly boolean[];
}

const overlap = (a: number, aw: number, b: number, bw: number): boolean =>
  Math.abs(a - b) < (aw + bw) / 2;

interface Slot {
  /** Where the group wants to anchor, in the side's outward coordinate (true time gap). */
  readonly at: number;
  /** How far its dots reach outward from the anchor. */
  readonly extent: number;
}

/**
 * Groups keep their true position. Going outward from you, a group is nudged FURTHER out
 * only if its cluster would come closer than CLEAR pitches to the one before it, and it is
 * pulled in only as far as keeps its last dot on the lane. Nobody is ever pulled toward you
 * to make room.
 */
function spreadOut(slots: readonly Slot[], start: number, pitch: number): number[] {
  // The outermost dot's centre stays a half dot inside the lane edge.
  const limit = 100 - pitch / 2;
  const pos: number[] = [];
  let end = start;
  for (const s of slots) {
    const floor = end + CLEAR * pitch;
    const p = Math.max(floor, Math.min(Math.max(s.at, floor), limit - s.extent));
    pos.push(p);
    end = p + s.extent;
  }
  return pos;
}

/**
 * Where a gap chip goes along the lane: the middle of the empty stretch [lo, hi] (in `at`
 * units) if it fits, slid along it clear of any obstacle, and otherwise beside the far group.
 * The result is a `y`, percent down the lane.
 */
export function placeChip(
  lo: number,
  hi: number,
  size: number,
  obstacles: readonly (readonly [number, number])[],
  fallbackAt: number,
): ChipSpot {
  if (hi - lo >= size) {
    const mid = (lo + hi) / 2;
    const free = (a: number): boolean =>
      a - size / 2 >= lo - 1e-9 &&
      a + size / 2 <= hi + 1e-9 &&
      obstacles.every(([from, to]) => a + size / 2 <= from || a - size / 2 >= to);
    if (free(mid)) return { y: 100 - mid, above: false };
    const step = size / 4;
    for (let d = step; d <= hi - lo; d += step) {
      if (free(mid - d)) return { y: 100 - (mid - d), above: false };
      if (free(mid + d)) return { y: 100 - (mid + d), above: false };
    }
  }
  // Beside the far group, but never hanging off either end of the lane.
  const half = size / 2;
  return { y: 100 - Math.min(100 - half, Math.max(half, fallbackAt)), above: true };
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
    chipAhead: null,
    chipBehind: null,
    motoY: gapToY(opts.motoGap ?? 0),
    tickHidden: TICKS.map(() => false),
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
  /** Distance outward from you, in `at` units, of the rider at index `i`, after `prev`. */
  const outward = (i: number, prev: number, room: number): number => {
    const r = known.get((own.riders[i] as SituationRider).kit);
    const floor = prev + ownShare * pitch;
    if (!r || !Number.isFinite(r.gap)) return floor;
    const onWheel =
      youS !== undefined && r.s !== undefined && Math.abs(r.s - youS) <= TUNING.draft.maxGap;
    if (onWheel) return floor;
    const real = Math.abs(gapToAt(r.gap) - YOU_AT);
    return Math.max(floor, Math.min(Math.max(real, CLEAR * pitch), room));
  };
  // Offsets along the lane in `at` units, + down, so ahead of you is negative.
  const offset: number[] = own.riders.map(() => 0);
  const lay = (dir: 1 | -1, room: number): void => {
    let prev = 0;
    for (let i = p - dir; i >= 0 && i < own.size; i -= dir) {
      prev = outward(i, prev, room);
      offset[i] = -dir * prev;
    }
  };
  lay(1, 100 - pitch / 2 - YOU_AT - reserve(ahead));
  lay(-1, YOU_AT - pitch / 2 - reserve(behind));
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

  const aheadAt = spreadOut(
    ahead.map((j) => ({ at: wantAhead(j), extent: reach(j) })),
    ownFront,
    pitch,
  );
  ahead.forEach((j, n) => {
    const g = groups[j] as RaceGroup;
    const at = aheadAt[n] as number;
    const s = share(g);
    // Anchored on the rider nearest you (the rear); the rest stand further up the lane.
    push(g, 100 - at, (i) => ({ k: -(g.size - 1 - i) * s, c: side(g, g.size - 1 - i) }));
    placed[j] = { y: 100 - at, k: (-(g.size - 1) / 2) * s, size: g.size, own: false };
  });

  const behindU = spreadOut(
    behind.map((j) => ({ at: wantBehind(j), extent: reach(j) })),
    100 - ownBack,
    pitch,
  );
  behind.forEach((j, n) => {
    const g = groups[j] as RaceGroup;
    const at = 100 - (behindU[n] as number);
    const s = share(g);
    // Anchored on the front rider; the rest trail below.
    push(g, 100 - at, (i) => ({ k: i * s, c: side(g, i) }));
    placed[j] = { y: 100 - at, k: ((g.size - 1) / 2) * s, size: g.size, own: false };
  });

  // Gap chips sit beside the empty stretch between your cluster and the next one each way.
  const firstAhead = ahead[0];
  const firstBehind = behind[0];
  const chipAhead =
    opts.chips?.ahead && firstAhead !== undefined
      ? placeChip(
          ownFront + pitch / 2,
          (aheadAt[0] as number) - pitch / 2,
          opts.chipH,
          [],
          (aheadAt[0] as number) + reach(firstAhead) / 2,
        )
      : null;
  const chipBehind =
    opts.chips?.behind && firstBehind !== undefined
      ? placeChip(
          100 - (behindU[0] as number) + pitch / 2,
          ownBack - pitch / 2,
          opts.chipH,
          [],
          100 - (behindU[0] as number) - reach(firstBehind) / 2,
        )
      : null;

  const motoY = motoPosition(opts.motoGap ?? 0, opts.motoBox, opts.riders, dots, pitch);
  // A tick's label sits at the lane's left edge, where a foreign group's count also goes.
  const countYs = placed.filter((g) => !g.own && g.size >= 2).map((g) => g.y + g.k * pitch);
  const tickHidden = TICKS.map((t) =>
    countYs.some((cy) => overlap(gapToY(t), opts.tickH, cy, opts.countH)),
  );

  return { dots, groups: placed, chipAhead, chipBehind, motoY, tickHidden };
}

const ARROW = { closing: '▶◀', opening: '◀▶', steady: '=' } as const;

export interface ChipView {
  readonly text: string;
  readonly arrow: string;
  readonly trend: NeighbourGap['trend'];
}

/**
 * The gap chip for the group ahead or behind: seconds and a trend cue that does not rely on
 * colour (closing ▶◀ filled, opening ◀▶ outlined, steady =). No chip at all for a gap that
 * is not a number.
 */
export function chipView(n: NeighbourGap | null): ChipView | null {
  if (!n || !Number.isFinite(n.seconds)) return null;
  return { text: `${formatSeconds(n.seconds)} s`, arrow: ARROW[n.trend], trend: n.trend };
}

export type StateKey = string;

/** Away beats off-the-back beats the bunch; a lone rider that is neither is SOLO. */
export function stateKey(s: Situation): StateKey {
  if (s.away) return 'away';
  if (s.offTheBack) return 'back';
  const size = s.groups.find((g) => g.hasPlayer)?.size ?? 1;
  return size > 1 ? `bunch:${size}` : 'solo';
}

/** The header, as the lines it is wrapped into for a narrow column (never truncated). */
export function stateView(key: StateKey): { lines: readonly string[]; tone: '' | 'hot' | 'gold' } {
  if (key === 'away') return { lines: ['AWAY'], tone: 'gold' };
  if (key === 'back') return { lines: ['OFF THE', 'BACK'], tone: 'hot' };
  if (key.startsWith('bunch:')) return { lines: ['IN THE', `BUNCH ×${key.slice(6)}`], tone: '' };
  return { lines: ['SOLO'], tone: '' };
}

/** "CHASE" over "+18%" while the catch-up help is on; no lines when there is none. */
export function chaseLines(chase: number): readonly string[] {
  const pct = Math.round((chase - 1) * 100);
  return Number.isFinite(pct) && pct >= 1 ? ['CHASE', `+${pct}%`] : [];
}
