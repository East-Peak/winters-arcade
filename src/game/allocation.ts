import { drawAt } from './chance';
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
  /** Whether each rider is in the live move (what the catch-up help and the riders read). */
  readonly members: readonly boolean[];
}

export const NO_ALLOCATION: Allocation = Object.freeze({
  tick: -1,
  roles: Object.freeze([]),
  since: Object.freeze([]),
  rest: Object.freeze([]),
  members: Object.freeze([]),
});

/** At most this many riders chase at once; a third hesitates. */
export const MAX_CHASERS = 2;
/** A rider that leaves a working job by choice waits this long before it may be given one again. */
export const REST_SECONDS = 6;
/** A rider may bridge to a move between these gaps (seconds), holding at least two boosts. */
export const BRIDGE_RANGE = [2, 6] as const;
/** The most seconds a rider spends on a bridge before it gives up by choice. */
export const BRIDGE_MAX = 25;
/** A bridge is given up (by choice) when the move gets further than this ahead. */
const BRIDGE_ABANDON = 9;
/** A rider needs this much more Legs than its floor to be sent to work: it is not sent straight back. */
export const LEGS_MARGIN = 0.15;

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
): Allocation {
  const live = move.move;
  const members = riders.map((r) => live !== null && live.riders.includes(r.profile.id));
  const allied = new Set<string>();
  riders.forEach((r, i) => {
    if (members[i] && r.profile.ally !== undefined) allied.add(r.profile.ally);
  });

  const roles: Role[] = [];
  const since: number[] = [];
  const rest: number[] = [];
  const candidates: number[] = [];
  const jumpers: number[] = [];
  let working = 0;
  let bridging = 0;
  riders.forEach((r, i) => {
    const before = prev.roles[i] ?? 'ride';
    since.push(prev.since[i] ?? 0);
    rest.push(prev.rest[i] ?? 0);
    roles.push('ride');
    const tactics = r.profile.tactics;
    if (live === null || members[i] || r.isPlayer || !tactics || r.finishTime !== null) return;
    if (r.profile.ally !== undefined && allied.has(r.profile.ally)) return;
    if (before === 'bridge' && r.brain.intent === 'bridge') {
      if (tick - (prev.since[i] ?? 0) >= BRIDGE_MAX || live.gap > BRIDGE_ABANDON) {
        rest[i] = tick + REST_SECONDS;
      } else {
        roles[i] = 'bridge';
        bridging++;
      }
    } else if (before === 'chase' && r.brain.intent === 'chase') {
      if (tick - (prev.since[i] ?? 0) >= tactics.pull) rest[i] = tick + REST_SECONDS;
      else {
        roles[i] = 'chase';
        working++;
      }
    } else if (before !== 'ride' && r.brain.intent !== before) {
      // It stopped itself, at its Legs floor: gone at once, and it rests before it is sent again,
      // so a rider that has just emptied itself is not back in the minute's count a few seconds on.
      rest[i] = tick + REST_SECONDS;
    } else if (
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

  roles.forEach((role, i) => {
    if (role !== (prev.roles[i] ?? 'ride')) since[i] = tick;
  });
  return { tick, roles, since, rest, members };
}
