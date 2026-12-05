import { TUNING } from '../sim';
import { anchor, nearestLap, occurrences, type CourseDefinition } from '../track/course';
import type { Track } from '../track/types';
import { GAME } from './config';
import type { Pickup, Race, Rider } from './types';

/** Why the rule in force keeps a rider from a cup: it leads the race, or it has a boost alight. */
export type CupBar = 'leader' | 'alight';

/**
 * Who may take a cup this step (`GAME.pickups.leaderTakes`; 0, the shipped game, bars the rider
 * leading the race; 1 bars nobody). Built once a step from the riders as they stand after moving;
 * the answer for a rider is why it is barred, or null when it may take one.
 */
export function cupBars(
  riders: readonly Rider[],
  course: CourseDefinition,
): (r: Rider, i: number) => CupBar | null {
  const cupRule: number = GAME.pickups.leaderTakes;
  if (cupRule === 1) return () => null;
  let leading = -1;
  riders.forEach((r, i) => {
    if (r.finishTime === null && (leading < 0 || r.s > (riders[leading] as Rider).s)) leading = i;
  });
  let clear = Infinity;
  const front = riders[leading];
  if (front) {
    let next = -Infinity;
    riders.forEach((r, i) => {
      if (i !== leading && r.finishTime === null && r.s > next) next = r.s;
    });
    clear = (front.s - next) / Math.max(front.v, GAME.minHoldSpeed);
  }
  return (r, i) => {
    if (cupRule === 4) return r.effort.attackTimeLeft > 0 ? 'alight' : null;
    if (i !== leading) return null;
    if (cupRule === 2) return clear >= GAME.pickups.leaderClear ? 'leader' : null;
    if (cupRule === 3) return r.effort.matches >= GAME.pickups.leaderBelow ? 'leader' : null;
    if (cupRule === 5) return r.effort.matches < GAME.pickups.leaderBelow ? 'leader' : null;
    if (cupRule === 6) return r.s < lastKom(course) ? 'leader' : null;
    if (cupRule === 7) {
      return r.s < lastKom(course) || clear < GAME.pickups.leaderClear ? 'leader' : null;
    }
    return 'leader';
  };
}

/** Where the last KOM of the race is, in race distance; a course without one has no "after it". */
function lastKom(course: CourseDefinition): number {
  const last = occurrences(course, 'kom').at(-1);
  return last ? anchor(last) : Infinity;
}

/**
 * The lap on which this rider is within reach of the cup, or null. The cup is one thing on the
 * road, met once a lap: it is the lap whose showing is nearest.
 */
export function cupLap(
  course: CourseDefinition,
  lapLength: number,
  pickup: Pickup,
  r: Rider,
): number | null {
  const { along, across } = GAME.pickups.reach;
  const nearest = course.laps === 1 ? 0 : nearestLap(course, pickup.s, r.s);
  const near =
    Math.abs(pickup.s + nearest * lapLength - r.s) <= along && Math.abs(pickup.d - r.d) <= across;
  return near ? nearest : null;
}

/**
 * The cup on the road that rider `i` is riding over and the rule in force keeps from it, with
 * the reason; null when there is none. A rider already carrying the most it can is not kept from
 * anything by the rule. It reads the race as a step left it, so it agrees with that step's rules.
 */
export function cupLeftBy(
  race: Race,
  track: Track,
  i: number,
): { index: number; why: CupBar } | null {
  const rider = race.riders[i];
  if (!rider || rider.effort.matches >= TUNING.effort.maxMatches) return null;
  const why = cupBars(race.riders, track.course)(rider, i);
  if (why === null) return null;
  const index = race.pickups.findIndex(
    (pickup) => !pickup.taken && cupLap(track.course, track.length, pickup, rider) !== null,
  );
  return index < 0 ? null : { index, why };
}
