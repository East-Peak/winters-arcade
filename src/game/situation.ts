import { anchor, occurrences, raceDistance } from '../track/course';
import { sampleAt } from '../track/query';
import { type Track } from '../track/types';
import { GAME } from './config';
import { effortState, type EffortState } from './readout';
import { cluster, GAP_MIN_SPEED, readRace } from './raceRead';
import type { Race, Rider } from './types';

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
 * The HUD's view of the race: the neutral read (`readRace`) seen from the player's seat. Who
 * is together, who has gone, who is off the back, and the gaps in front of and behind the
 * player's group. Times are real: distance over the player's own speed, for every pair, which
 * is why the groups are cut again here at that pace and not taken from the neutral read.
 * Riders who have finished are dropped (the player never is): no dot, no group, no gap that
 * keeps growing to someone who is not riding any more.
 */
export function raceSituation(race: Race, track: Track): Situation {
  const player = race.riders[0];
  const here = player?.s ?? 0;
  const pace = Math.max(player?.v ?? 0, GAP_MIN_SPEED);
  const everyone = readRace(race).riders;
  const order = everyone.filter((e) => e.isPlayer || !e.finished);
  const clusters = cluster(order, () => pace);

  const groups: RaceGroup[] = clusters.map((members) => {
    const hasPlayer = members.some((e) => e.isPlayer);
    const nearest = members.reduce((best, e) =>
      Math.abs(e.s - here) < Math.abs(best.s - here) ? e : best,
    );
    return {
      riders: members.map(({ index: kit }) => {
        const rider = race.riders[kit] as Rider;
        return {
          kit,
          isPlayer: rider.isPlayer,
          effort: effortState(rider, sampleAt(track, rider.s).grade),
          windUp: rider.windUp > 0,
        };
      }),
      size: members.length,
      hasPlayer,
      gap: hasPlayer ? 0 : (nearest.s - here) / pace,
    };
  });

  const mine = clusters.findIndex((members) => members.some((e) => e.isPlayer));
  const myCluster = clusters[mine] ?? [];
  const myFront = myCluster[0];
  const myBack = myCluster[myCluster.length - 1];

  const trendOf = (closingSpeed: number): NeighbourGap['trend'] =>
    closingSpeed > TREND_DEADBAND
      ? 'closing'
      : closingSpeed < -TREND_DEADBAND
        ? 'opening'
        : 'steady';

  const upCluster = mine > 0 ? clusters[mine - 1] : undefined;
  const upBack = upCluster?.[upCluster.length - 1];
  const ahead: NeighbourGap | null =
    upCluster && upBack && myFront
      ? {
          seconds: (upBack.s - myFront.s) / pace,
          size: upCluster.length,
          trend: trendOf(myFront.v - upBack.v),
        }
      : null;

  const downCluster = mine >= 0 ? clusters[mine + 1] : undefined;
  const downFront = downCluster?.[0];
  const behind: NeighbourGap | null =
    downCluster && downFront && myBack
      ? {
          seconds: (myBack.s - downFront.s) / pace,
          size: downCluster.length,
          trend: trendOf(downFront.v - myBack.v),
        }
      : null;

  // The catch-up help the rules give goes by the nearest wheel, finished or not.
  const wheelAhead = everyone.filter((e) => e.s > here).pop();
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

export interface PlayerGaps {
  readonly ahead: NeighbourGap | null;
  readonly behind: NeighbourGap | null;
}

/**
 * The gap chips for the radar, measured from the player rather than from the edges of the
 * player's group: the time to the back of the group up the road, and to the front of the group
 * behind. Display only. `raceSituation`'s own `ahead` and `behind` stay edge to edge, which
 * is what the banners and barks read.
 */
export function playerGaps(race: Race): PlayerGaps {
  const player = race.riders[0];
  const pace = Math.max(player?.v ?? 0, GAP_MIN_SPEED);
  const order = readRace(race).riders.filter((e) => e.isPlayer || !e.finished);
  const clusters = cluster(order, () => pace);
  const mine = clusters.findIndex((members) => members.some((e) => e.isPlayer));
  const me = clusters[mine]?.find((e) => e.isPlayer);
  if (!me) return { ahead: null, behind: null };
  const trend = (closingSpeed: number): NeighbourGap['trend'] =>
    closingSpeed > TREND_DEADBAND
      ? 'closing'
      : closingSpeed < -TREND_DEADBAND
        ? 'opening'
        : 'steady';
  const up = clusters[mine - 1];
  const upBack = up?.[up.length - 1];
  const down = clusters[mine + 1];
  const downFront = down?.[0];
  return {
    ahead:
      up && upBack
        ? { seconds: (upBack.s - me.s) / pace, size: up.length, trend: trend(me.v - upBack.v) }
        : null,
    behind:
      down && downFront
        ? {
            seconds: (me.s - downFront.s) / pace,
            size: down.length,
            trend: trend(downFront.v - me.v),
          }
        : null,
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
