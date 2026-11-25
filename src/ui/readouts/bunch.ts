/** Bunch-radar maths: gaps in seconds → positions on a lane, dot layout inside groups, labels. */
import type { NeighbourGap, RaceGroup, Situation } from '../../game/situation';
import { formatSeconds } from './format';

/** The player sits here, in percent from the left of the lane: more room ahead than behind. */
export const YOU_AT = 36;
/** Dots keep this far (percent) from either end of the lane. */
export const EDGE = 3;
/** Gap time over which the lane's scale bends: offset = half × (1 − exp(−|t| / SCALE_S)). */
export const SCALE_S = 2.5;
/**
 * Group-to-group spacing, in percent of the lane, assumed when pushing crowded groups
 * apart. The dots inside a group use a fixed pixel pitch in CSS instead, so a wide lane
 * does not stretch the bunch.
 */
export const PITCH_PCT = 5;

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

export interface RadarLayout {
  readonly dots: readonly DotPlacement[];
  readonly groups: readonly GroupPlacement[];
  /** Where the gap chips go: halfway across the empty stretch to the next group each way. */
  readonly aheadMid: number | null;
  readonly behindMid: number | null;
}

const EMPTY: RadarLayout = { dots: [], groups: [], aheadMid: null, behindMid: null };

interface Slot {
  /** Where the group wants to anchor, in the side's outward coordinate. */
  readonly at: number;
  /** How far its dots reach outward from the anchor. */
  readonly extent: number;
}

/**
 * Spread groups (nearest first) outward so none crowds the one before it: push out from
 * the near end, then pull back in from the far end if the last one would pass the limit.
 * When there is genuinely no room the groups overlap rather than leave the lane.
 */
function spread(slots: readonly Slot[], start: number, limit: number): number[] {
  const pos: number[] = [];
  let end = start;
  for (const s of slots) {
    const p = Math.max(s.at, end + PITCH_PCT);
    pos.push(p);
    end = p + s.extent;
  }
  let room = limit;
  for (let i = slots.length - 1; i >= 0; i--) {
    const s = slots[i] as Slot;
    const p = Math.min(pos[i] as number, room - s.extent);
    pos[i] = p;
    room = p - PITCH_PCT;
  }
  return pos;
}

export function layoutRadar(groups: readonly RaceGroup[]): RadarLayout {
  const mine = groups.findIndex((g) => g.hasPlayer);
  const own = groups[mine];
  if (!own) return EMPTY;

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
  const ownFront = YOU_AT + p * PITCH_PCT;
  const ownBack = YOU_AT - (own.size - 1 - p) * PITCH_PCT;

  // Up the road and behind, nearest first. Each side is spread in its own outward coordinate.
  const ahead: number[] = [];
  for (let j = mine - 1; j >= 0; j--) ahead.push(j);
  const behind: number[] = [];
  for (let j = mine + 1; j < groups.length; j++) behind.push(j);

  const aheadX = spread(
    ahead.map((j) => ({
      at: gapToX((groups[j] as RaceGroup).gap),
      extent: ((groups[j] as RaceGroup).size - 1) * PITCH_PCT,
    })),
    ownFront,
    100 - EDGE,
  );
  ahead.forEach((j, n) => {
    const g = groups[j] as RaceGroup;
    const x = aheadX[n] as number;
    push(g, x, (i) => g.size - 1 - i);
    placed[j] = { x, k: (g.size - 1) / 2, size: g.size, own: false };
  });
  const firstAhead = aheadX[0];
  const aheadMid = firstAhead === undefined ? null : (ownFront + firstAhead) / 2;

  const behindU = spread(
    behind.map((j) => ({
      at: 100 - gapToX((groups[j] as RaceGroup).gap),
      extent: ((groups[j] as RaceGroup).size - 1) * PITCH_PCT,
    })),
    100 - ownBack,
    100 - EDGE,
  );
  behind.forEach((j, n) => {
    const g = groups[j] as RaceGroup;
    const x = 100 - (behindU[n] as number);
    push(g, x, (i) => -i);
    placed[j] = { x, k: -(g.size - 1) / 2, size: g.size, own: false };
  });
  const firstBehind = behindU[0];
  const behindMid = firstBehind === undefined ? null : (ownBack + (100 - firstBehind)) / 2;

  return { dots, groups: placed, aheadMid, behindMid };
}

const ARROW = { away: '▶', toward: '◀', steady: '=' } as const;

export interface ChipView {
  readonly text: string;
  readonly arrow: string;
  readonly trend: NeighbourGap['trend'];
}

/**
 * The gap chip for the group ahead or behind: seconds, and an arrow showing which way the
 * gap is moving (toward you or away), toned by trend by the caller.
 */
export function chipView(n: NeighbourGap | null, side: 'ahead' | 'behind'): ChipView | null {
  if (!n) return null;
  // Ahead lives to the right, behind to the left; "closing" points at you from either side.
  const toward = side === 'ahead' ? ARROW.toward : ARROW.away;
  const away = side === 'ahead' ? ARROW.away : ARROW.toward;
  const arrow = n.trend === 'closing' ? toward : n.trend === 'opening' ? away : ARROW.steady;
  return { text: `${formatSeconds(n.seconds)} s`, arrow, trend: n.trend };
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
