/**
 * The race ladder's maths. The lane is a vertical ruler of time gaps at the right edge, front
 * of the race UP, and every dot stands at its true gap: equal seconds are equal distance, ahead
 * or behind. The scale is linear at any moment; its range (zoom.ts) steps to fit the race.
 * Positions are percent down the lane (`y`).
 */
import type { RaceGroup } from '../../game/situation';
import { TUNING } from '../../sim';

/** The player sits here, in percent down the lane: more room ahead than behind. */
export const YOU_Y = 62;
const YOU_AT = 100 - YOU_Y;
/** Dots keep this far (percent) from either end of the lane. */
export const EDGE = 3;
/** Percent of the lane above you, and below you, that gaps can use. */
export const AHEAD_ROOM = 100 - EDGE - YOU_AT;
export const BEHIND_ROOM = YOU_AT - EDGE;

/**
 * Time gap (+ ahead, − behind) → percent up from the bottom of the lane. `range` is the seconds
 * from you to the top of the lane; the same seconds-per-percent holds below you, so the lane
 * shows BEHIND_ROOM / AHEAD_ROOM as many seconds behind. A gap beyond either end pins to it.
 */
function gapToAt(t: number, range: number): number {
  if (!Number.isFinite(t)) return YOU_AT;
  return Math.min(100 - EDGE, Math.max(EDGE, YOU_AT + (t * AHEAD_ROOM) / range));
}

/** Time gap (+ ahead, − behind) → percent down the lane: ahead is toward the top. */
export function gapToY(t: number, range: number): number {
  return 100 - gapToAt(t, range);
}

/** On your wheel: close enough along the road to be in your draft, so drawn against you. */
export function onWheel(youS: number | undefined, s: number | undefined): boolean {
  return youS !== undefined && s !== undefined && Math.abs(s - youS) <= TUNING.draft.maxGap;
}

export interface DotPlacement {
  readonly kit: number;
  readonly isPlayer: boolean;
  /** Where the rider stands at their own true gap, percent down the lane. */
  readonly y: number;
  readonly rivet: boolean;
  readonly windUp: boolean;
  /** A rival alone in their group: drawn bigger, since there is no pill around them. */
  readonly lone: boolean;
}

export interface GroupPlacement {
  /** The group's anchor: its nearest rider's true gap (yours for your own group), percent down. */
  readonly y: number;
  /** Offset of the middle of its dots from the anchor, in dot pitches, + down. */
  readonly k: number;
  readonly size: number;
  /** Length of the cluster from its first dot to its last, in dot pitches. */
  readonly span: number;
  /** A pill fits round it: two or more riders together. Your own group only when all are on your wheel. */
  readonly pill: boolean;
  readonly own: boolean;
}

/** Sizes along the lane in percent of its height (pixel size / lane height). */
export interface LayoutOptions {
  /** One dot pitch, which a pill's length is counted in. */
  readonly pitch: number;
  /** Just the ref's striped box, which must stay inside the lane. */
  readonly motoBox: number;
  /** Seconds from you to the top of the lane (see zoom.ts). */
  readonly range: number;
  /** The ref's gap, on the same ruler as everyone. */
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

/** A rider's gap as drawn: their own when known, else their group's. NaN when neither is a number. */
export function riderGap(
  kit: number,
  group: RaceGroup,
  known: ReadonlyMap<number, { readonly gap: number }>,
): number {
  const own = known.get(kit)?.gap;
  return own !== undefined && Number.isFinite(own) ? own : group.gap;
}

export function layoutRadar(groups: readonly RaceGroup[], opts: LayoutOptions): RadarLayout {
  const none: RadarLayout = { dots: [], groups: [], motoY: gapToY(opts.motoGap ?? 0, opts.range) };
  const mine = groups.findIndex((g) => g.hasPlayer);
  const own = groups[mine];
  if (!own) return none;
  const known = new Map((opts.riders ?? []).map((r) => [r.kit, r]));
  const youS = known.get(own.riders.find((r) => r.isPlayer)?.kit ?? -1)?.s;

  /** A gap with no real number has no true place: it pins to the end of the lane on its side. */
  const place = (gap: number, up: boolean): number =>
    Number.isFinite(gap) ? gapToY(gap, opts.range) : up ? EDGE : 100 - EDGE;

  const dots: DotPlacement[] = [];
  const placed: GroupPlacement[] = [];
  groups.forEach((g, index) => {
    const up = index < mine;
    // Each rider stands at their own gap; one with none known stands at the group's.
    const ys = g.riders.map((r) => {
      if (r.isPlayer) return YOU_Y;
      return place(riderGap(r.kit, g, known), up);
    });
    g.riders.forEach((r, i) =>
      dots.push({
        kit: r.kit,
        isPlayer: r.isPlayer,
        y: ys[i] as number,
        rivet: r.effort === 'rivet',
        windUp: r.windUp,
        lone: g.size === 1 && !r.isPlayer,
      }),
    );
    const top = Math.min(...ys);
    const bottom = Math.max(...ys);
    const anchor = g.hasPlayer ? YOU_Y : place(g.gap, up);
    placed[index] = {
      y: anchor,
      k: ((top + bottom) / 2 - anchor) / opts.pitch,
      size: g.size,
      span: (bottom - top) / opts.pitch,
      pill: g.hasPlayer
        ? g.size >= 2 && g.riders.every((r) => r.isPlayer || onWheel(youS, known.get(r.kit)?.s))
        : g.size >= 2,
      own: g.hasPlayer,
    };
  });

  const half = opts.motoBox / 2;
  const motoY = Math.min(100 - half, Math.max(half, gapToY(opts.motoGap ?? 0, opts.range)));
  return { dots, groups: placed, motoY };
}
