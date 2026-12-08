import { finishLine, lapNumber, occurrences } from '../track/course';
import { sampleAt, sectorAt } from '../track/query';
import { type Track } from '../track/types';
import type { Wind } from '../sim';
import type { Race, Rider } from './types';

/** How hard a rider is going, as the rider list and the 3D rider show it. */
export type EffortState = 'cruising' | 'working' | 'rivet';

export interface RiderReadout {
  readonly id: string;
  readonly name: string;
  /** Index into the kit palette (the rider's index in the race). */
  readonly kit: number;
  readonly isPlayer: boolean;
  /** 1-based, by distance covered. */
  readonly place: number;
  readonly s: number;
  /** Speed, m/s. */
  readonly v: number;
  /** Seconds ahead of (+) or behind (−) the player at the player's speed; 0 for the player. */
  readonly gap: number;
  readonly effort: EffortState;
  /** Winding up to attack: the tell. */
  readonly windUp: boolean;
}

export interface Readout {
  /** The wind this race is ridden in (the map's mark reads it). */
  readonly wind: Wind;
  /** Front of the race first. */
  readonly riders: readonly RiderReadout[];
  readonly moto: { readonly s: number; readonly watching: boolean };
  /** The player's distance along the course, metres. */
  readonly s: number;
  /** Road gradient under the player, rise over run. */
  readonly grade: number;
  readonly sector: string;
  /** Metres to the next KOM banner, or null once over the last. */
  readonly toKom: number | null;
  readonly toFinish: number;
  /** The lap the player is on, from 1: a lap ends at the line; the last holds everything past it. */
  readonly lap: number;
  /** Seconds to the next rider up the road, or null when leading. */
  readonly gapAhead: number | null;
  /** The leader, once clear of the next rider by a real gap. */
  readonly offFront: {
    readonly id: string;
    readonly name: string;
    readonly kit: number;
    readonly seconds: number;
  } | null;
}

/** Legs below this read as empty. */
const EMPTY_LEGS = 0.25;
/** A rider out of the wheels is working on anything steeper than this. */
const WORKING_GRADE = 0.03;
const TIRED_LEGS = 0.5;
/** Gaps are quoted at no less than this speed, so a near-stop doesn't read as minutes. */
const GAP_MIN_SPEED = 5;
/** The leader is "off the front" with this many seconds on the next rider. */
const OFF_FRONT_SECONDS = 2;

/**
 * Cruising: sheltered and comfortable. Working: in the wind on a climb, or getting
 * tired. On the rivet: attacking, about to, or empty. Read from the same state the
 * simulation uses, so what the icon says is what is happening.
 */
export function effortState(rider: Rider, grade: number): EffortState {
  if (rider.windUp > 0 || rider.effort.attackTimeLeft > 0 || rider.effort.legs < EMPTY_LEGS)
    return 'rivet';
  if ((rider.draft === 0 && grade > WORKING_GRADE) || rider.effort.legs < TIRED_LEGS)
    return 'working';
  return 'cruising';
}

/** Everything the HUD shows about the state of the race, derived in one place. */
export function raceReadout(race: Race, track: Track): Readout {
  const player = race.riders[0];
  const pace = Math.max(player?.v ?? 0, GAP_MIN_SPEED);
  const here = player?.s ?? 0;
  // Road order as the results will count it: the player's penalty seconds are time
  // already lost, so riders within that many seconds behind rank ahead (as livePlace does).
  const owed = player?.penalty.penaltySeconds ?? 0;
  const standing = (rider: Rider): number => (rider.isPlayer ? rider.s : rider.s + rider.v * owed);
  const order = race.riders
    .map((rider, kit) => ({ rider, kit }))
    .sort((a, b) => standing(b.rider) - standing(a.rider));
  const riders = order.map(({ rider, kit }, i) => ({
    id: rider.profile.id,
    name: rider.profile.name,
    kit,
    isPlayer: rider.isPlayer,
    place: i + 1,
    s: rider.s,
    v: rider.v,
    gap: rider.isPlayer ? 0 : (rider.s - here) / pace,
    effort: effortState(rider, sampleAt(track, rider.s).grade),
    windUp: rider.windUp > 0,
  }));

  const mine = riders.findIndex((r) => r.isPlayer);
  const next = mine > 0 ? riders[mine - 1] : undefined;
  const [first, second] = order;
  const lead =
    first && second
      ? (first.rider.s - second.rider.s) / Math.max(second.rider.v, GAP_MIN_SPEED)
      : 0;
  // Include the line itself: the HUD reads zero under the gantry before moving to the next KOM.
  const top = occurrences(track.course, 'kom').find((o) => o.at >= here);
  return {
    wind: race.wind,
    riders,
    moto: { s: race.moto.s, watching: race.moto.watching },
    s: here,
    grade: sampleAt(track, here).grade,
    sector: sectorAt(track, here).name,
    toKom: top ? top.at - here : null,
    toFinish: Math.max(0, finishLine(track.course).at - here),
    lap: lapNumber(track.course, here),
    gapAhead: next ? next.gap : null,
    offFront:
      first && lead >= OFF_FRONT_SECONDS
        ? {
            id: first.rider.profile.id,
            name: first.rider.profile.name,
            kit: first.kit,
            seconds: lead,
          }
        : null,
  };
}
