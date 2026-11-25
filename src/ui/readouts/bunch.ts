/** Bunch-radar maths: gaps in seconds → positions on a lane, dot layout inside groups, labels. */
import type { NeighbourGap, RaceGroup, Situation } from '../../game/situation';
import { formatSeconds } from './format';

/** The player sits here, in percent from the left of the lane: more room ahead than behind. */
export const YOU_AT = 36;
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

/** Time gap (+ ahead, − behind) → percent across the lane. */
export function gapToX(t: number): number {
  return t >= 0 ? YOU_AT + gapOffset(t, AHEAD_HALF) : YOU_AT + gapOffset(t, BEHIND_HALF);
}

export interface DotPlacement {
  readonly kit: number;
  readonly isPlayer: boolean;
  /** Group anchor, percent across the lane. */
  readonly x: number;
  /** Offset from the anchor in dot pitches (a pixel pitch set in CSS). */
  readonly k: number;
  readonly rivet: boolean;
  readonly windUp: boolean;
}

export interface GroupPlacement {
  readonly x: number;
  /** Offset of the group's centre from its anchor, in pitches. */
  readonly k: number;
  readonly size: number;
  readonly own: boolean;
}

export interface ChipSpot {
  /** Centre of the chip, percent across the lane. */
  readonly x: number;
  /** Anchored over the far group because the stretch is too narrow for the chip. */
  readonly above: boolean;
}

/** Ticks at ±1 s and ±5 s. */
export const TICKS = [-5, -1, 1, 5] as const;
/** Clear space between two clusters, centre to centre, in dot pitches. */
export const CLEAR = 1.5;

/** Sizes in percent of the lane (pixel size / lane width), plus what to draw. */
export interface LayoutOptions {
  /** One dot pitch. */
  readonly pitch: number;
  readonly chipW: number;
  readonly motoW: number;
  /** Just the ref's striped box, which must stay inside the lane. */
  readonly motoBox: number;
  readonly tickW: number;
  readonly youW: number;
  /** The ref's gap, and every rider's gap, to place the ref among the dots. */
  readonly motoGap?: number;
  readonly riders?: readonly { readonly kit: number; readonly gap: number }[];
  /** Which neighbours have a chip to place. */
  readonly chips?: { readonly ahead: boolean; readonly behind: boolean };
  /** Touch layouts draw the ref below the dot row, where it can sit on the YOU label. */
  readonly motoBelow?: boolean;
}

export interface RadarLayout {
  readonly dots: readonly DotPlacement[];
  readonly groups: readonly GroupPlacement[];
  readonly chipAhead: ChipSpot | null;
  readonly chipBehind: ChipSpot | null;
  readonly motoX: number;
  /** Per TICKS entry: its label would sit under a chip or the ref. */
  readonly tickHidden: readonly boolean[];
  readonly youHidden: boolean;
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
 * pulled in only as far as keeps its last dot on the lane. Nobody is ever pulled toward you to make room.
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
 * Where a gap chip goes: the middle of the empty stretch [lo, hi] if it fits, slid along it
 * clear of any obstacle, and otherwise anchored over the far group.
 */
export function placeChip(
  lo: number,
  hi: number,
  width: number,
  obstacles: readonly (readonly [number, number])[],
  fallbackX: number,
): ChipSpot {
  if (hi - lo >= width) {
    const mid = (lo + hi) / 2;
    const free = (x: number): boolean =>
      x - width / 2 >= lo - 1e-9 &&
      x + width / 2 <= hi + 1e-9 &&
      obstacles.every(([a, b]) => x + width / 2 <= a || x - width / 2 >= b);
    if (free(mid)) return { x: mid, above: false };
    const step = width / 4;
    for (let d = step; d <= hi - lo; d += step) {
      if (free(mid - d)) return { x: mid - d, above: false };
      if (free(mid + d)) return { x: mid + d, above: false };
    }
  }
  // Over the far group, but never hanging off either end of the lane.
  const half = width / 2;
  return { x: Math.min(100 - half, Math.max(half, fallbackX)), above: true };
}

/** Find the ref among the drawn riders, interpolating its gap between the ones either side. */
function motoPosition(
  gap: number,
  box: number,
  riders: LayoutOptions['riders'],
  dots: readonly DotPlacement[],
  pitch: number,
): number {
  const knots: { t: number; x: number }[] = [];
  for (const r of riders ?? []) {
    const d = dots.find((dot) => dot.kit === r.kit);
    if (d && Number.isFinite(r.gap)) knots.push({ t: r.gap, x: d.x + d.k * pitch });
  }
  const clampX = (x: number): number => Math.min(100 - box / 2, Math.max(box / 2, x));
  if (knots.length === 0 || !Number.isFinite(gap)) return clampX(gapToX(gap));
  knots.sort((a, b) => a.t - b.t || a.x - b.x);
  const first = knots[0] as { t: number; x: number };
  const last = knots[knots.length - 1] as { t: number; x: number };
  if (gap <= first.t) return clampX(first.x + gapToX(gap) - gapToX(first.t));
  if (gap >= last.t) return clampX(last.x + gapToX(gap) - gapToX(last.t));
  let i = 0;
  while (i + 1 < knots.length && (knots[i + 1] as { t: number }).t <= gap) i++;
  const a = knots[i] as { t: number; x: number };
  const b = knots[i + 1] as { t: number; x: number };
  return clampX(a.x + ((b.x - a.x) * (gap - a.t)) / (b.t - a.t));
}

export function layoutRadar(groups: readonly RaceGroup[], opts: LayoutOptions): RadarLayout {
  const none: RadarLayout = {
    dots: [],
    groups: [],
    chipAhead: null,
    chipBehind: null,
    motoX: gapToX(opts.motoGap ?? 0),
    tickHidden: TICKS.map(() => false),
    youHidden: false,
  };
  const mine = groups.findIndex((g) => g.hasPlayer);
  const own = groups[mine];
  if (!own) return none;
  const pitch = opts.pitch;

  const dots: DotPlacement[] = [];
  const placed: GroupPlacement[] = [];
  const push = (g: RaceGroup, x: number, kOf: (i: number) => number): void => {
    g.riders.forEach((r, i) =>
      dots.push({
        kit: r.kit,
        isPlayer: r.isPlayer,
        x,
        k: kOf(i),
        rivet: r.effort === 'rivet',
        windUp: r.windUp,
      }),
    );
  };

  // Your group: you are fixed; riders ahead of you (earlier in the list) sit to the right.
  const p = Math.max(
    0,
    own.riders.findIndex((r) => r.isPlayer),
  );
  push(own, YOU_AT, (i) => p - i);
  placed[mine] = { x: YOU_AT, k: p - (own.size - 1) / 2, size: own.size, own: true };
  const ownFront = YOU_AT + p * pitch;
  const ownBack = YOU_AT - (own.size - 1 - p) * pitch;

  const ahead: number[] = [];
  for (let j = mine - 1; j >= 0; j--) ahead.push(j);
  const behind: number[] = [];
  for (let j = mine + 1; j < groups.length; j++) behind.push(j);
  const reach = (j: number): number => ((groups[j] as RaceGroup).size - 1) * pitch;
  // A non-finite gap has no true place: it just takes the next free one.
  const wantAhead = (j: number): number => {
    const g = (groups[j] as RaceGroup).gap;
    return Number.isFinite(g) ? gapToX(g) : -Infinity;
  };
  const wantBehind = (j: number): number => {
    const g = (groups[j] as RaceGroup).gap;
    return Number.isFinite(g) ? 100 - gapToX(g) : -Infinity;
  };

  const aheadX = spreadOut(
    ahead.map((j) => ({ at: wantAhead(j), extent: reach(j) })),
    ownFront,
    pitch,
  );
  ahead.forEach((j, n) => {
    const g = groups[j] as RaceGroup;
    const x = aheadX[n] as number;
    push(g, x, (i) => g.size - 1 - i);
    placed[j] = { x, k: (g.size - 1) / 2, size: g.size, own: false };
  });

  const behindU = spreadOut(
    behind.map((j) => ({ at: wantBehind(j), extent: reach(j) })),
    100 - ownBack,
    pitch,
  );
  behind.forEach((j, n) => {
    const g = groups[j] as RaceGroup;
    const x = 100 - (behindU[n] as number);
    push(g, x, (i) => -i);
    placed[j] = { x, k: -(g.size - 1) / 2, size: g.size, own: false };
  });

  // Gap chips sit in the empty stretch between your cluster and the next one each way.
  const firstAhead = ahead[0];
  const firstBehind = behind[0];
  const chipAhead =
    opts.chips?.ahead && firstAhead !== undefined
      ? placeChip(
          ownFront + pitch / 2,
          (aheadX[0] as number) - pitch / 2,
          opts.chipW,
          [],
          (aheadX[0] as number) + reach(firstAhead) / 2,
        )
      : null;
  const chipBehind =
    opts.chips?.behind && firstBehind !== undefined
      ? placeChip(
          100 - (behindU[0] as number) + pitch / 2,
          ownBack - pitch / 2,
          opts.chipW,
          [],
          100 - (behindU[0] as number) - reach(firstBehind) / 2,
        )
      : null;

  const motoX = motoPosition(opts.motoGap ?? 0, opts.motoBox, opts.riders, dots, pitch);
  const tickHidden = TICKS.map((t) => {
    const x = gapToX(t);
    return (
      overlap(x, opts.tickW, motoX, opts.motoW) ||
      (chipAhead !== null && overlap(x, opts.tickW, chipAhead.x, opts.chipW)) ||
      (chipBehind !== null && overlap(x, opts.tickW, chipBehind.x, opts.chipW))
    );
  });
  const youHidden = opts.motoBelow === true && overlap(YOU_AT, opts.youW, motoX, opts.motoW);

  return { dots, groups: placed, chipAhead, chipBehind, motoX, tickHidden, youHidden };
}

const ARROW = { closing: '\u25b6\u25c0', opening: '\u25c0\u25b6', steady: '=' } as const;

export interface ChipView {
  readonly text: string;
  readonly arrow: string;
  readonly trend: NeighbourGap['trend'];
}

/**
 * The gap chip for the group ahead or behind: seconds and a trend cue that does not rely on
 * colour or on which side the chip is on (closing ▶◀ filled, opening ◀▶ outlined, steady =).
 * No chip at all for a gap that is not a number.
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

export function stateView(key: StateKey): { text: string; tone: '' | 'hot' | 'gold' } {
  if (key === 'away') return { text: 'AWAY', tone: 'gold' };
  if (key === 'back') return { text: 'OFF THE BACK', tone: 'hot' };
  if (key.startsWith('bunch:')) return { text: `IN THE BUNCH ×${key.slice(6)}`, tone: '' };
  return { text: 'SOLO', tone: '' };
}

/** "CHASE +18%" while the catch-up help is on. */
export function chaseText(chase: number): string {
  const pct = Math.round((chase - 1) * 100);
  return Number.isFinite(pct) && pct >= 1 ? `CHASE +${pct}%` : '';
}
