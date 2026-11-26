import { anchor, occurrences, raceDistance } from '../track/course';
import { sampleAt } from '../track/query';
import { type Track } from '../track/types';
import { GAME } from './config';
import { effortState, type EffortState } from './readout';
import type { Race } from './types';

/** Riders within this many seconds of the wheel ahead are in the same group. */
const GROUP_GAP = 1;
/** Gaps are quoted at no less than this speed, so a near-stop doesn't read as minutes. */
const GAP_MIN_SPEED = 5;
/** A closing speed below this, m/s, reads as "steady". */
const TREND_DEADBAND = 0.3;
/** Losing the group ahead by this many seconds is "off the back". */
const OFF_BACK_SECONDS = 1.5;
/** Leading with this many seconds on the next group is "away". */
const AWAY_SECONDS = 2;

export interface SituationRider {
  /** Index into the kit palette (the rider's index in the race). */
  readonly kit: number;
  readonly isPlayer: boolean;
  readonly effort: EffortState;
  readonly windUp: boolean;
}

export interface RaceGroup {
  /** Front of the group first. */
  readonly riders: readonly SituationRider[];
  readonly size: number;
  readonly hasPlayer: boolean;
  /**
   * Seconds from the player to the nearest rider of this group at the player's pace:
   * positive up the road, negative behind, 0 for the player's own group.
   */
  readonly gap: number;
}

export interface NeighbourGap {
  /** Seconds between the player's group and that group, edge to edge. Always positive. */
  readonly seconds: number;
  /** How many riders are in that group. */
  readonly size: number;
  readonly trend: 'closing' | 'opening' | 'steady';
}

export interface Situation {
  /** Front of the race first. */
  readonly groups: readonly RaceGroup[];
  /** The next group up the road, or null when the player's group leads. */
  readonly ahead: NeighbourGap | null;
  /** The next group behind, or null when the player's group is last. */
  readonly behind: NeighbourGap | null;
  /** Dropped: there is a group up the road and it has gone. */
  readonly offTheBack: boolean;
  /** Clear at the front. */
  readonly away: boolean;
  /** The ref, on the same scale as the groups. */
  readonly moto: { readonly gap: number; readonly watching: boolean };
  /** The catch-up help the player is getting right now (1 = none). */
  readonly chase: number;
}

/**
 * The race read from above: who is together, who has gone, who is off the back, and
 * the gaps in front of and behind the player's group. Times are real — distance over
 * the player's own speed — not an estimate at a nominal pace.
 */
export function raceSituation(race: Race, track: Track): Situation {
  const player = race.riders[0];
  const here = player?.s ?? 0;
  const pace = Math.max(player?.v ?? 0, GAP_MIN_SPEED);
  const everyone = race.riders
    .map((rider, kit) => ({ rider, kit }))
    .sort((a, b) => b.rider.s - a.rider.s);
  // A rider who has crossed the line is no longer in the race the radar reads: no dot, no
  // group, no gap that keeps growing to someone who is not riding any more.
  const order = everyone.filter((e) => e.rider.isPlayer || e.rider.finishTime === null);

  const clusters: (typeof order)[] = [];
  for (const entry of order) {
    const current = clusters[clusters.length - 1];
    const last = current?.[current.length - 1];
    if (current && last && (last.rider.s - entry.rider.s) / pace <= GROUP_GAP) current.push(entry);
    else clusters.push([entry]);
  }

  const groups: RaceGroup[] = clusters.map((cluster) => {
    const hasPlayer = cluster.some((e) => e.rider.isPlayer);
    const nearest = cluster.reduce((best, e) =>
      Math.abs(e.rider.s - here) < Math.abs(best.rider.s - here) ? e : best,
    );
    return {
      riders: cluster.map(({ rider, kit }) => ({
        kit,
        isPlayer: rider.isPlayer,
        effort: effortState(rider, sampleAt(track, rider.s).grade),
        windUp: rider.windUp > 0,
      })),
      size: cluster.length,
      hasPlayer,
      gap: hasPlayer ? 0 : (nearest.rider.s - here) / pace,
    };
  });

  const mine = clusters.findIndex((cluster) => cluster.some((e) => e.rider.isPlayer));
  const myCluster = clusters[mine] ?? [];
  const myFront = myCluster[0]?.rider;
  const myBack = myCluster[myCluster.length - 1]?.rider;

  const trendOf = (closingSpeed: number): NeighbourGap['trend'] =>
    closingSpeed > TREND_DEADBAND
      ? 'closing'
      : closingSpeed < -TREND_DEADBAND
        ? 'opening'
        : 'steady';

  const upCluster = mine > 0 ? clusters[mine - 1] : undefined;
  const upBack = upCluster?.[upCluster.length - 1]?.rider;
  const ahead: NeighbourGap | null =
    upCluster && upBack && myFront
      ? {
          seconds: (upBack.s - myFront.s) / pace,
          size: upCluster.length,
          trend: trendOf(myFront.v - upBack.v),
        }
      : null;

  const downCluster = mine >= 0 ? clusters[mine + 1] : undefined;
  const downFront = downCluster?.[0]?.rider;
  const behind: NeighbourGap | null =
    downCluster && downFront && myBack
      ? {
          seconds: (myBack.s - downFront.s) / pace,
          size: downCluster.length,
          trend: trendOf(downFront.v - myBack.v),
        }
      : null;

  // The catch-up help the rules give goes by the nearest wheel, finished or not.
  const wheelAhead = everyone.filter((e) => e.rider.s > here).pop()?.rider;
  return {
    groups,
    ahead,
    behind,
    offTheBack: ahead !== null && ahead.seconds >= OFF_BACK_SECONDS,
    away: ahead === null && behind !== null && behind.seconds >= AWAY_SECONDS,
    moto: { gap: (race.moto.s - here) / pace, watching: race.moto.watching },
    chase: chaseBoost(wheelAhead ? (wheelAhead.s - here) / pace : null),
  };
}

type ChaseTuning = { readonly [K in keyof typeof GAME.chase]: number };

/**
 * Catch-up help, the same for every rider: nothing while you are on a wheel, then a
 * power bonus that grows with the gap to the rider ahead, up to a cap. It makes getting
 * back on possible, not free — and the leader, with nobody ahead, gets none.
 */
export function chaseBoost(gapSeconds: number | null, t: ChaseTuning = GAME.chase): number {
  if (gapSeconds === null || !(gapSeconds > t.from)) return 1;
  const share = Math.min(1, (gapSeconds - t.from) / (t.full - t.from));
  return 1 + t.bonus * share;
}

/** How steep a piece of road is, as the profile colours it. */
export type GradeBand = 'down' | 'flat' | 'rolling' | 'climb' | 'steep';

export function gradeBand(grade: number): GradeBand {
  if (grade < -0.01) return 'down';
  if (grade <= 0.01) return 'flat';
  if (grade <= 0.04) return 'rolling';
  if (grade <= 0.08) return 'climb';
  return 'steep';
}

export interface RoadAhead {
  readonly points: readonly {
    /** Metres up the road from the rider. */
    readonly ahead: number;
    /** Height relative to where the rider is now, metres. */
    readonly rise: number;
    readonly band: GradeBand;
  }[];
  readonly min: number;
  readonly max: number;
  readonly marks: readonly { readonly kind: 'feed' | 'kom' | 'finish'; readonly ahead: number }[];
}

/**
 * The road from the rider forward: its shape, how steep each piece is, and what is
 * coming (the feed, the KOM, the line). The rider sits at the left edge and the terrain
 * scrolls toward them, so a ramp is on screen before it is under the wheels.
 */
export function roadAhead(track: Track, s: number, span: number, steps: number): RoadAhead {
  const total = raceDistance(track.course);
  const from = Math.min(Math.max(0, s), total);
  const reach = Math.min(span, total - from);
  const base = sampleAt(track, from).y;
  let min = 0;
  let max = 0;
  const points = Array.from({ length: steps + 1 }, (_, i) => {
    const ahead = Math.min((i * span) / steps, reach);
    const sample = sampleAt(track, from + ahead);
    const rise = sample.y - base;
    min = Math.min(min, rise);
    max = Math.max(max, rise);
    return { ahead, rise, band: gradeBand(sample.grade) };
  });
  const marks = (['feed', 'kom', 'finish'] as const)
    .flatMap((kind) => occurrences(track.course, kind).map((o) => ({ kind, at: anchor(o) })))
    .filter((m) => m.at > from && m.at - from <= span)
    .map((m) => ({ kind: m.kind, ahead: m.at - from }))
    .sort((a, b) => a.ahead - b.ahead);
  return { points, min, max, marks };
}
