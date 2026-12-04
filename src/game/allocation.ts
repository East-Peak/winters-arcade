import { drawAt } from './chance';
import { cluster, paceOf } from './raceRead';
import type { MoveState } from './move';
import type { Rider } from './types';

/*
 * Who works (B4): ONE pure function, run once each whole second by the race, hands every rider a
 * job for the next second, from the race as it is and what it assigned the second before. Riders
 * read their job (`brain/index.ts`); they never decide it each for themselves, so three riders
 * cannot all believe they are the only chaser, and a replay rides the same choices. Any chance in it
 * is a stateless draw from the race and the tick (`chance.ts`). Ties are broken by roster index.
 */

/** What a rider is asked to do for the next second. */
export type Role = 'ride' | 'chase' | 'bridge' | 'block';

export interface Allocation {
  /** The whole second this was made at, or -1 on a race that has none (a course without tactics). */
  readonly tick: number;
  /** Each rider's job, in roster order. */
  readonly roles: readonly Role[];
  /** The tick each rider's current job began. */
  readonly since: readonly number[];
  /** The tick before which a rider that swung off by choice is not given a working job again. */
  readonly rest: readonly number[];
  /** For a blocker holding the front: the whole seconds in a row that a rider of the field has been ahead of it. */
  readonly passed: readonly number[];
  /**
   * The distance of the front of the field's bunch (its largest group of riders not in the move; ties, the one
   * further forward) while a move is live, else -1. The catch-up help reaches a field rider only behind it.
   */
  readonly bunchS: number;
  /** The rider who sits up at the front of the field (eases) while a move is live and nobody works; -1 if none. */
  readonly sitUp: number;
  /** Whether each rider is in the live move (what the catch-up help and the riders read). */
  readonly members: readonly boolean[];
}

export const NO_ALLOCATION: Allocation = Object.freeze({
  tick: -1,
  roles: Object.freeze([]),
  since: Object.freeze([]),
  rest: Object.freeze([]),
  passed: Object.freeze([]),
  sitUp: -1,
  bunchS: -1,
  members: Object.freeze([]),
});

/** At most this many riders chase at once; a third hesitates. */
export const MAX_CHASERS = 2;
/** A rider that leaves a working job by choice waits this long before it may be given one again. */
export const REST_SECONDS = 6;
/** Blocking stops this far (metres) from the finish line. */
export const BLOCK_LAST = 600;
/** The longest a rider holds the front as a blocker before it lets go by choice, seconds. */
export const BLOCK_MAX = 30;
/** A blocker that has been passed this many seconds in a row gives way (more than two seconds). */
export const BLOCK_PASSED = 3;
/** A rider may bridge to a move between these gaps (seconds), holding at least two boosts. */
export const BRIDGE_RANGE = [2, 6] as const;
/** The most seconds a rider spends on a bridge before it gives up by choice. */
export const BRIDGE_MAX = 25;
/** A bridge is given up (by choice) when the move gets further than this ahead. */
const BRIDGE_ABANDON = 9;
/**
 * A rider is not given a working job again until this long after it began the last one, so no rider
 * enters a job more than six times in any minute, however quickly it leaves it.
 */
export const MIN_CYCLE = 10;
/** A rider who has finished or been disqualified is out of the tactics: no job, no move, no ally to anyone. */
const isOut = (r: Rider): boolean => r.finishTime !== null || r.penalty.disqualified;

/** A rider needs this much more Legs than its floor to be sent to work: it is not sent straight back. */
export const LEGS_MARGIN = 0.15;

/** The tick before which a rider that left a job (begun at `since`) at `tick` is not given another. */
const restFrom = (since: number, tick: number): number =>
  Math.max(tick + REST_SECONDS, since + MIN_CYCLE);

/**
 * The jobs for the second `tick`. With no live move nobody works. With one, a computer rider in the
 * field (not the player, not in the move, with no ally in it) who is not resting, has the Legs and
 * is far enough behind to care, steps up with the chance its willingness gives; the most willing
 * first, then roster order, until two are chasing. A rider already chasing keeps going until its
 * pull is over (then it swings off by choice and rests); it stops at once, with no rest, when the
 * move ends or an ally joins it (a forced exit), or when it ran out of Legs on its own.
 */
export function allocate(
  prev: Allocation,
  riders: readonly Rider[],
  move: MoveState,
  key: number,
  tick: number,
  /** Blocking stops for a rider at or beyond this distance (the last stretch of the race). */
  limit = Infinity,
): Allocation {
  const live = move.move;
  const members = riders.map(
    (r) => live !== null && !isOut(r) && live.riders.includes(r.profile.id),
  );
  const allied = new Set<string>();
  riders.forEach((r, i) => {
    if (members[i] && r.profile.ally !== undefined) allied.add(r.profile.ally);
  });

  const roles: Role[] = [];
  const since: number[] = [];
  const rest: number[] = [];
  const passed: number[] = [];
  const blockers: number[] = [];
  let blocking = 0;
  const candidates: number[] = [];
  const jumpers: number[] = [];
  let working = 0;
  let bridging = 0;
  riders.forEach((r, i) => {
    const before = prev.roles[i] ?? 'ride';
    since.push(prev.since[i] ?? 0);
    rest.push(prev.rest[i] ?? 0);
    passed.push(0);
    roles.push('ride');
    const tactics = r.profile.tactics;
    // Whatever it was doing, it is not given another working job in the tick it leaves one (a forced change
    // honors the spacing as a chosen one does, below).
    const wasWorking = before !== 'ride';
    if (live === null || members[i] || r.isPlayer || !tactics || isOut(r)) return;
    if (r.profile.ally !== undefined && allied.has(r.profile.ally)) {
      // An ally of the move does not chase: it blocks, one at a time.
      if (before === 'block' && r.brain.intent === 'block') {
        // Only a rider already holding the front can be passed.
        const holding = r.brain.memory.hold === 1;
        const ahead =
          holding && riders.some((o, j) => j !== i && !members[j] && !isOut(o) && o.s > r.s);
        const times = ahead ? (prev.passed[i] ?? 0) + 1 : 0;
        if (r.s >= limit) return;
        if (tick - (prev.since[i] ?? 0) >= BLOCK_MAX || times >= BLOCK_PASSED) {
          rest[i] = restFrom(prev.since[i] ?? 0, tick);
        } else {
          roles[i] = 'block';
          passed[i] = times;
          blocking++;
        }
      } else if (!wasWorking && tick >= rest[i]! && r.s < limit) blockers.push(i);
      return;
    }
    if (before === 'bridge' && r.brain.intent === 'bridge') {
      if (tick - (prev.since[i] ?? 0) >= BRIDGE_MAX || live.gap > BRIDGE_ABANDON) {
        rest[i] = restFrom(prev.since[i] ?? 0, tick);
      } else {
        roles[i] = 'bridge';
        bridging++;
      }
    } else if (before === 'chase' && r.brain.intent === 'chase') {
      if (tick - (prev.since[i] ?? 0) >= tactics.pull) rest[i] = restFrom(prev.since[i] ?? 0, tick);
      else {
        roles[i] = 'chase';
        working++;
      }
    } else if (before !== 'ride' && r.brain.intent !== before) {
      // It stopped itself, at its Legs floor: gone at once, and it rests before it is sent again,
      // so a rider that has just emptied itself is not back in the minute's count a few seconds on.
      rest[i] = restFrom(prev.since[i] ?? 0, tick);
    } else if (
      !wasWorking &&
      tick >= rest[i]! &&
      r.effort.legs >= tactics.floor + LEGS_MARGIN &&
      drawAt(key, tick, i) < tactics.willing
    ) {
      if (
        tactics.bridges &&
        r.effort.matches >= 2 &&
        live.gap >= BRIDGE_RANGE[0] &&
        live.gap <= BRIDGE_RANGE[1]
      ) {
        jumpers.push(i);
      } else if (live.gap >= tactics.care) {
        candidates.push(i);
      }
    }
  });

  const willing = (i: number): number => riders[i]?.profile.tactics?.willing ?? 0;
  const byWillingness = (a: number, b: number): number => willing(b) - willing(a) || a - b;
  // One rider bridges at a time; the others who could have jumped go to the chase if they care.
  jumpers.sort(byWillingness);
  if (bridging === 0 && jumpers[0] !== undefined) roles[jumpers.shift() as number] = 'bridge';
  for (const i of jumpers) {
    if (live !== null && live.gap >= (riders[i]?.profile.tactics?.care ?? Infinity))
      candidates.push(i);
  }
  candidates.sort(byWillingness);
  for (const i of candidates.slice(0, Math.max(0, MAX_CHASERS - working))) roles[i] = 'chase';
  // A new blocker is sent only when someone is working to bring the move back: there is nothing to block otherwise.
  if (blocking === 0 && blockers.length > 0 && roles.some((r) => r === 'chase' || r === 'bridge')) {
    const nearest = blockers.reduce((best, i) =>
      (riders[i] as Rider).s > (riders[best] as Rider).s ? i : best,
    );
    roles[nearest] = 'block';
  }

  roles.forEach((role, i) => {
    const before = prev.roles[i] ?? 'ride';
    if (role === before) return;
    since[i] = tick;
    // However a job ended (even when the move did it), the next is not before ten seconds after this began.
    if (before !== 'ride') rest[i] = Math.max(rest[i] as number, (prev.since[i] ?? 0) + MIN_CYCLE);
  });
  // While a move is live and no one is chasing or bridging, the front rider of the field sits up.
  let sitUp = -1;
  if (live !== null && !roles.some((r) => r === 'chase' || r === 'bridge')) {
    let front = -1;
    riders.forEach((r, i) => {
      if (members[i] || isOut(r)) return;
      if (front < 0 || r.s > (riders[front] as Rider).s) front = i;
    });
    const leader = riders[front];
    if (leader && !leader.isPlayer && roles[front] === 'ride' && leader.s < limit) sitUp = front;
  }
  // The front of the field's bunch: the largest group of riders not in the move (ties, the one further forward).
  let bunchS = -1;
  if (live !== null) {
    const field = riders.filter((r, i) => !members[i] && !isOut(r)).sort((a, b) => b.s - a.s);
    let bunch: readonly Rider[] = [];
    for (const group of cluster(field, paceOf)) if (group.length > bunch.length) bunch = group;
    bunchS = bunch[0]?.s ?? -1;
  }
  return { tick, roles, since, rest, passed, sitUp, bunchS, members };
}
