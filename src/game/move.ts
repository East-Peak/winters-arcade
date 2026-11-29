import { cluster, GROUP_GAP, paceOf, type RaceRead, type ReadRider } from './raceRead';

/*
 * The move (B4 step 1): a group of riders up the road of the field, as a thing the race keeps.
 * It is a set of rider ids (never "the largest group", so a move does not vanish when the field
 * behind it splits), advanced by a pure transition once each whole second of race time: the
 * previous state and the race read in, the next state out. Plain data, nothing to carry but what
 * is in the state, so a golden can record it and a replay reproduces it.
 *
 * Nothing reads it yet: it changes no rider's behavior.
 */

/** A move exists once its gap to the field passes this many seconds... */
export const FORM_GAP = 1.5;
/** ...and ends, caught, when the gap falls under this. */
export const END_GAP = 1;
/** Riders within a second of the move for this many ticks join it; a member left this far behind leaves. */
export const JOIN_SECONDS = 2;
/** The smoothed change in the gap that counts as growing or closing, seconds per second. */
export const TREND_BAND = 0.1;
/** How much of the newest change in the gap goes into the trend: about three seconds of memory. */
const TREND_WEIGHT = 0.5;

export interface Move {
  /** Rider ids in roster order. */
  readonly riders: readonly string[];
  /** The tick at which it formed. */
  readonly since: number;
  /** Seconds from the field's front rider to the move's rearmost rider, at the field rider's pace. */
  readonly gap: number;
  /** The gap's smoothed change, seconds per second: positive while the move is pulling away. */
  readonly trend: number;
  /**
   * Whole ticks (only the non-zero ones) a rider has been at the edge of the move: for a rider
   * outside it, how long it has been within a second of it; for a member, how long the nearest
   * member up the road of it has been more than a second away.
   */
  readonly streak: Readonly<Record<string, number>>;
}

/** How the last move ended: `caught` by the field, or it `race` (it holds half the riders or more). */
export interface MoveEnd {
  readonly how: 'caught' | 'race';
  readonly at: number;
  /** Who was in it when it ended. */
  readonly riders: readonly string[];
}

export interface MoveState {
  /** Ticks run so far: the race clock in whole seconds. */
  readonly tick: number;
  /** The live move, or null. At most one: a second group up the road is part of the field until this one ends. */
  readonly move: Move | null;
  /** The last move to end, kept until the next one forms. */
  readonly ended: MoveEnd | null;
}

export const NO_MOVE: MoveState = Object.freeze({ tick: 0, move: null, ended: null });

/** Is this rider in the live move? */
export function inMove(state: MoveState, id: string): boolean {
  return state.move?.riders.includes(id) ?? false;
}

/** Is the move pulling away, being closed down, or holding its gap? */
export function moveTrend(move: Move): 'growing' | 'closing' | 'steady' {
  if (move.trend > TREND_BAND) return 'growing';
  if (move.trend < -TREND_BAND) return 'closing';
  return 'steady';
}

const byRoster = (a: ReadRider, b: ReadRider): number => a.index - b.index;

/** Seconds from rider `a` to the nearest of `others` on the road, at `a`'s own pace. */
function nearest(a: ReadRider, others: readonly ReadRider[]): number {
  let best = Infinity;
  for (const o of others) if (o !== a) best = Math.min(best, Math.abs(o.s - a.s));
  return best / paceOf(a);
}

/**
 * The gap from the field's bunch up to the rear of `members`, seconds at the bunch's pace. The
 * field is everyone not in the move, front of the road first; its bunch is its largest group
 * (ties: the one further forward), so a lone rider coming up to the move is a joiner and never
 * the field catching it. This reads the field only: the move's own identity is its ids.
 */
function gapTo(members: readonly ReadRider[], field: readonly ReadRider[]): number {
  let bunch: ReadRider[] = [];
  for (const group of cluster(field, paceOf)) if (group.length > bunch.length) bunch = group;
  const front = bunch[0] as ReadRider;
  const rear = members.reduce((back, r) => (r.s < back.s ? r : back));
  return (rear.s - front.s) / paceOf(front);
}

function ended(tick: number, how: MoveEnd['how'], riders: readonly string[]): MoveState {
  return { tick, move: null, ended: { how, at: tick, riders } };
}

/**
 * The next state of the move, at whole second `tick`. A live move gains riders that have been
 * within a second of it for two ticks and loses members that have been apart as long; it ends
 * `caught` when its gap to the field's front falls under END_GAP, or as the race when it holds
 * half the riders or more. With no live move, one forms when riders up the road of the field's
 * bunch (its largest group; ties, the one further forward) are clear of it by more than FORM_GAP: the
 * front-most such break makes the move, and a front group of half the riders or more is the
 * race, not a move. Pure: same state and read in, same state out.
 */
export function stepMove(prev: MoveState, read: RaceRead, tick: number): MoveState {
  // Still in the race: not finished, not thrown out. A disqualified rider is in no tactical group.
  const racing = read.riders.filter((r) => !r.finished && !r.disqualified);
  const half = Math.ceil(read.riders.length / 2);
  return prev.move ? advance(prev, prev.move, racing, half, tick) : form(prev, racing, half, tick);
}

function advance(
  prev: MoveState,
  move: Move,
  racing: readonly ReadRider[],
  half: number,
  tick: number,
): MoveState {
  const inside = racing.filter((r) => move.riders.includes(r.id));
  const outside = racing.filter((r) => !move.riders.includes(r.id));
  const streak: Record<string, number> = {};
  const members = new Set(inside.map((r) => r.id));
  for (const r of outside) {
    const count = nearest(r, inside) <= GROUP_GAP ? (move.streak[r.id] ?? 0) + 1 : 0;
    if (count >= JOIN_SECONDS) members.add(r.id);
    else if (count > 0) streak[r.id] = count;
  }
  for (const r of inside) {
    // A member is left behind when the nearest member up the road of it is more than a second away;
    // the front rider of the move is never left.
    const ahead = inside.filter((o) => o.s > r.s);
    const apart = ahead.length > 0 && nearest(r, ahead) > GROUP_GAP;
    const count = apart ? (move.streak[r.id] ?? 0) + 1 : 0;
    if (count >= JOIN_SECONDS) members.delete(r.id);
    else if (count > 0) streak[r.id] = count;
  }
  const riders = racing.filter((r) => members.has(r.id)).sort(byRoster);
  const ids = riders.map((r) => r.id);
  if (riders.length === 0) return ended(tick, 'race', move.riders);
  const field = racing.filter((r) => !members.has(r.id));
  if (riders.length >= half || field.length === 0) return ended(tick, 'race', ids);
  const gap = gapTo(riders, field);
  if (gap < END_GAP) return ended(tick, 'caught', ids);
  const trend = TREND_WEIGHT * (gap - move.gap) + (1 - TREND_WEIGHT) * move.trend;
  return { tick, move: { riders: ids, since: move.since, gap, trend, streak }, ended: prev.ended };
}

function form(
  prev: MoveState,
  racing: readonly ReadRider[],
  half: number,
  tick: number,
): MoveState {
  const none: MoveState = { tick, move: null, ended: prev.ended };
  const groups = cluster(racing, paceOf);
  let field = 0;
  groups.forEach((g, i) => {
    if (g.length > (groups[field] as ReadRider[]).length) field = i;
  });
  for (let k = 0; k < field; k++) {
    // Everyone from the front of the road down to here, against the front rider of the next group.
    const members = groups.slice(0, k + 1).flat();
    const gap = gapTo(members, groups.slice(k + 1).flat());
    if (gap <= FORM_GAP) continue;
    if (members.length >= half) return none;
    const riders = [...members].sort(byRoster);
    return {
      tick,
      move: { riders: riders.map((r) => r.id), since: tick, gap, trend: 0, streak: {} },
      ended: null,
    };
  }
  return none;
}
