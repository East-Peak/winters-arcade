import { TUNING } from '../sim';
import { anchor, nearestLap, occurrences, type CourseDefinition } from '../track/course';
import type { Track } from '../track/types';
import { courseRules } from './courseRules';
import { GAME } from './config';
import type { CupView } from '../render/view';
import type { Pickup, Race, Rider } from './types';

/** Why the rule in force keeps a rider from a cup: it leads the race (clear, as shipped), or it has a boost alight. */
export type CupBar = 'leader' | 'alight';

/**
 * Who may take a cup this step (`GAME.pickups.leaderTakes`; 2, the shipped game, bars the rider
 * leading the race only when it is clear of the next rider by `leaderClear` seconds: the cups are
 * open to a rider on the front of a group; 1 bars nobody). Built once a step from the riders as they stand after moving;
 * the answer for a rider is why it is barred, or null when it may take one.
 */
export function cupBars(
  riders: readonly Rider[],
  course: CourseDefinition,
): (r: Rider, i: number) => CupBar | null {
  const cupRule: number = courseRules(course).leaderTakes ?? GAME.pickups.leaderTakes;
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
 * Does the rule in force keep the cups from rider `i` as the race stands: is it the leader the
 * rule bars (as shipped, one clear of the next rider by `leaderClear` seconds)? This is what the picture shows (the player's cups as ghosts) and what the HUD
 * explains. It is about the leader's rule only: a rider carrying the most it can, one who has
 * finished, a race that is over and a boost alight (mode 4) are other reasons, not this one.
 */
export function cupsKeptFrom(race: Race, track: Track, i: number): boolean {
  if (race.cooperation) return false;
  const rider = race.riders[i];
  if (!rider || race.phase !== 'racing' || rider.finishTime !== null) return false;
  if (rider.effort.matches >= TUNING.effort.maxMatches) return false;
  return cupBars(race.riders, track.course)(rider, i) === 'leader';
}

/**
 * How a cup is shown at race time `now`: never hidden. Taken, it is coming back, with how far
 * along the respawn it is (`GAME.pickups.respawn`, whoever it will be for). On the road it is a
 * ghost when the rule keeps it from the player (`kept`, see `cupsKeptFrom`) and solid otherwise,
 * with the seconds since it was put back.
 */
export function cupShown(pickup: Pickup, now: number, kept: boolean): CupView {
  if (pickup.taken) {
    const left = (pickup.readyAt - now) / GAME.pickups.respawn;
    return { kind: 'respawning', progress: Math.min(1, Math.max(0, 1 - left)) };
  }
  return { kind: kept ? 'ghost' : 'solid', back: now - pickup.readyAt };
}
