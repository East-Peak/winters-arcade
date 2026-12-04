import type { Race } from './types';

/** Riders within this many seconds of the wheel ahead are in the same group. */
export const GROUP_GAP = 1;
/** Gaps are quoted at no less than this speed, so a near-stop doesn't read as minutes. */
export const GAP_MIN_SPEED = 5;

export interface ReadRider {
  /** The rider's profile id: stable for the whole race, whatever the order on the road. */
  readonly id: string;
  /** Place in the race's roster (index 0 is the player). */
  readonly index: number;
  readonly isPlayer: boolean;
  readonly s: number;
  readonly v: number;
  /** Thrown out of the race (a disqualified rider is still listed, but belongs to no tactical group). */
  readonly disqualified: boolean;
  /** Has crossed the line. A finished rider is still listed, but belongs to no group. */
  readonly finished: boolean;
  /** Index into `groups`, front group first; null once the rider has finished. */
  readonly group: number | null;
}

export interface ReadGroup {
  /** Rider ids, front of the group first. */
  readonly riders: readonly string[];
}

/**
 * The race as it is, from nobody's seat: no rider is the observer. Brains and the HUD both
 * read it; the HUD's player-relative view is a projection of it (see `raceSituation`).
 */
export interface RaceRead {
  /** Everyone, front of the road first; riders level on the road are in roster order. */
  readonly riders: readonly ReadRider[];
  /** Riders still racing, front group first. */
  readonly groups: readonly ReadGroup[];
}

/**
 * Splits a front-first line of riders into groups: a rider joins the group of the wheel
 * ahead when it is within GROUP_GAP seconds of it, the gap being the distance over `pace`
 * of the rider behind. The neutral read paces each pair by the rear rider's own speed; the
 * HUD paces every pair by the player's.
 */
export function cluster<T extends { readonly s: number }>(
  line: readonly T[],
  pace: (rear: T) => number,
): T[][] {
  const clusters: T[][] = [];
  for (const entry of line) {
    const current = clusters[clusters.length - 1];
    const last = current?.[current.length - 1];
    if (current && last && (last.s - entry.s) / pace(entry) <= GROUP_GAP) current.push(entry);
    else clusters.push([entry]);
  }
  return clusters;
}

/** The speed gaps from this rider are quoted at. */
export const paceOf = (rider: { readonly v: number }): number => Math.max(rider.v, GAP_MIN_SPEED);

/**
 * Reads the race. **Group rule:** among riders still racing, in order up the road, a rider is
 * in the same group as the wheel ahead of it when the gap to that wheel is at most GROUP_GAP
 * (1 s), the gap being metres over the REAR rider's own speed (at least GAP_MIN_SPEED).
 * Groups chain: A within a second of B and B within a second of C is one group of three.
 */
export function readRace(race: Race): RaceRead {
  const line = race.riders
    .map((rider, index) => ({
      id: rider.profile.id,
      index,
      isPlayer: rider.isPlayer,
      s: rider.s,
      v: rider.v,
      finished: rider.finishTime !== null,
      disqualified: rider.penalty.disqualified,
    }))
    .sort((a, b) => b.s - a.s);
  const groups = cluster(
    line.filter((r) => !r.finished),
    paceOf,
  );
  const groupOf = new Map<string, number>();
  groups.forEach((g, i) => g.forEach((r) => groupOf.set(r.id, i)));
  return {
    riders: line.map((r) => ({ ...r, group: groupOf.get(r.id) ?? null })),
    groups: groups.map((g) => ({ riders: g.map((r) => r.id) })),
  };
}

function find(read: RaceRead, id: string): ReadRider {
  const found = read.riders.find((r) => r.id === id);
  if (!found) throw new Error(`no rider "${id}" in this race`);
  return found;
}

/**
 * Seconds from rider `from` to rider `to`, at `from`'s own speed (floored at GAP_MIN_SPEED):
 * how long `from` needs to ride to where `to` is now. Positive when `to` is up the road,
 * negative when behind. So the gap one way is not the negative of the other unless both
 * ride at the same speed.
 */
export function gapToRider(read: RaceRead, from: string, to: string): number {
  const a = find(read, from);
  return (find(read, to).s - a.s) / paceOf(a);
}

/**
 * Seconds from rider `from` to the nearest rider of group `group` (by distance), on the same
 * convention; 0 when `from` is in that group.
 */
export function gapToGroup(read: RaceRead, from: string, group: number): number {
  const a = find(read, from);
  if (a.group === group) return 0;
  const members = read.groups[group];
  if (!members) throw new Error(`no group ${group} in this race`);
  const nearest = members.riders
    .map((id) => find(read, id))
    .reduce((best, r) => (Math.abs(r.s - a.s) < Math.abs(best.s - a.s) ? r : best));
  return (nearest.s - a.s) / paceOf(a);
}
