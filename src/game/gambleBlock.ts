import { GAME } from './config';
import { clamp, holdLaneSteer } from './dynamics';
import type { Control, Race, Rider } from './types';
import { sampleAt } from '../track/query';
import type { Track } from '../track';
import { TUNING } from '../sim';
import { cluster, paceOf } from './raceRead';

/** Experimental only: no shared race tuning changes. */
export const GAMBLE_BLOCK = {
  lanes: [0.1, 0.9, 1.7, 2.5, 3.3],
  hold: 3.5,
  maxOccupied: 4,
  assemble: 8,
  cooldown: 65,
  maxEpisodes: 2,
  nearby: 30,
  fourLanes: [0.1, 1.08, 2.06, 3.04],
  stable: 0.3,
  pace: 0.85,
} as const;
export interface Formation {
  readonly slots: readonly { index: number; d: number }[];
  readonly started: number;
  readonly heldAt: number | null;
  readonly occupiedFor: number;
  readonly nextAt: number;
  readonly episodes: number;
  readonly s: number;
  readonly pace: number;
}
const empty = (): Formation => ({
  slots: [],
  started: 0,
  heldAt: null,
  occupiedFor: 0,
  nextAt: 10,
  episodes: 0,
  s: 0,
  pace: 0,
});

/** Union of real contact intervals in the next two bike lengths. No virtual wall. */
export function corridorsClosed(riders: readonly Rider[], s: number): boolean {
  const bodies = riders
    .slice(1)
    .filter(
      (r) =>
        r.finishTime === null &&
        !r.penalty.disqualified &&
        r.s > s &&
        r.s - s <= GAME.bump.length * 2,
    );
  // Require a narrow physical row, not a projection of a slalom onto the lane.
  return bodies.some((front) => {
    const row = bodies
      .filter((r) => r.s >= front.s && r.s - front.s <= GAME.bump.length / 2)
      .sort((a, b) => a.d - b.d);
    let edge: number = TUNING.centerline.overLineD;
    for (const r of row) {
      if (r.d - GAME.bump.width >= edge) return false;
      edge = Math.max(edge, r.d + GAME.bump.width);
      if (edge > GAME.steering.roadEdge) return true;
    }
    return false;
  });
}
function assembled(race: Race, slots: Formation['slots']): boolean {
  const riders = [race.riders[0]!, ...slots.map((s) => race.riders[s.index]!)];
  return corridorsClosed(riders, Math.min(...riders.slice(1).map((r) => r.s)) - 0.1);
}

/** A visible attack has cleared ten meters, before the tactical move's 1.5-second confirmation. */
export function departingAttack(race: Race): number {
  if (race.allocation.tick < 0) return -1;
  const me = race.riders[0]!;
  return race.riders.findIndex(
    (r, i) =>
      i > 0 &&
      r.finishTime === null &&
      !r.penalty.disqualified &&
      r.effort.attackTimeLeft > 0 &&
      r.s - me.s > 8 &&
      r.s - me.s < 80 &&
      race.riders.every(
        (other, j) =>
          j === i ||
          other.finishTime !== null ||
          other.penalty.disqualified ||
          other.s >= r.s ||
          r.s - other.s >= 10,
      ),
  );
}

export function stepFormation(race: Race, blockUntil = Infinity): Formation | undefined {
  if (race.refRule !== 'gamble') return undefined;
  const prev = race.formation ?? empty();
  if (prev.slots.length) {
    const closed = assembled(race, prev.slots);
    const heldAt = closed ? (prev.heldAt ?? race.time) : null;
    const occupiedFor = prev.occupiedFor + (closed ? GAME.dt : 0);
    const expired =
      heldAt === null
        ? race.time - prev.started >= GAMBLE_BLOCK.assemble
        : race.time - heldAt >= GAMBLE_BLOCK.hold;
    if (
      race.riders[0]!.s >= blockUntil ||
      expired ||
      occupiedFor + 1e-9 >= GAMBLE_BLOCK.maxOccupied ||
      prev.slots.some((s) => race.riders[s.index]!.finishTime !== null)
    )
      return { ...prev, slots: [], nextAt: race.time + GAMBLE_BLOCK.cooldown };
    return {
      ...prev,
      heldAt,
      occupiedFor,
      s: prev.slots.reduce((s, slot) => s + race.riders[slot.index]!.s, 0) / prev.slots.length,
    };
  }
  const me = race.riders[0]!;
  if (
    me.s + me.v * (GAMBLE_BLOCK.assemble + GAMBLE_BLOCK.hold) >= blockUntil ||
    race.allocation.members[0] ||
    race.time < prev.nextAt ||
    prev.episodes >= GAMBLE_BLOCK.maxEpisodes
  )
    return prev;
  const departure = departingAttack(race);
  const field = race.riders
    .map((r, index) => ({ ...r, index }))
    .filter(
      (r) =>
        r.index !== departure &&
        !race.allocation.members[r.index] &&
        r.finishTime === null &&
        !r.penalty.disqualified,
    )
    .sort((a, b) => b.s - a.s);
  const bunch = cluster(field, paceOf).find((g) => g.some((r) => r.index === 0)) ?? [];
  const blocking =
    race.allocation.roles.some((r) => r === 'block') ||
    ((race.move.move !== null || departure >= 0) &&
      !bunch.some((r) => ['chase', 'bridge'].includes(race.allocation.roles[r.index] ?? 'ride')));
  if (!blocking) return prev;
  const nearby = bunch.filter(
    (r) =>
      r.index > 0 &&
      r.effort.attackTimeLeft <= 0 &&
      r.s - me.s >= GAME.bump.length &&
      r.s - me.s <= GAMBLE_BLOCK.nearby,
  );
  if (nearby.length < GAMBLE_BLOCK.fourLanes.length) return prev;
  const lanes =
    nearby.length >= GAMBLE_BLOCK.lanes.length ? GAMBLE_BLOCK.lanes : GAMBLE_BLOCK.fourLanes;
  const selected = nearby
    .sort((a, b) => a.s - b.s)
    .slice(0, lanes.length)
    .map((r) => ({ r, index: r.index }));
  selected.sort((a, b) => a.r.d - b.r.d || a.index - b.index);
  const slots = selected.map(({ index }, i) => ({ index, d: lanes[i]! }));
  return {
    slots,
    started: race.time,
    heldAt: assembled(race, slots) ? race.time : null,
    occupiedFor: 0,
    nextAt: prev.nextAt,
    episodes: prev.episodes + 1,
    s: selected.reduce((s, { r }) => s + r.s, 0) / selected.length,
    pace: (selected.reduce((s, { r }) => s + r.v, 0) / selected.length) * GAMBLE_BLOCK.pace,
  };
}
export function formationControl(race: Race, index: number, track: Track): Control | undefined {
  if (race.refRule !== 'gamble') return;
  const f = race.formation;
  const slot = f?.slots.find((s) => s.index === index);
  if (!f || !slot) return;
  const r = race.riders[index]!;
  const bend = sampleAt(track, r.s).curvature;
  const pace = Math.min(
    f.pace,
    f.slots.reduce((v, slot) => v + race.riders[slot.index]!.v, 0) / f.slots.length,
  );
  const speed = pace + clamp((f.s - r.s) * 2, -5, 5);
  return {
    steer: clamp((slot.d - r.d) * 1.8 + holdLaneSteer(r.v, bend), -1, 1),
    action: false,
    ease: r.v > speed + 0.05,
    push: r.v < speed - 0.1,
  };
}
export function boxedState(race: Race, riders: readonly Rider[], impeded: boolean) {
  const me = riders[0]!;
  const blockedFor =
    impeded &&
    me.d >= TUNING.centerline.overLineD &&
    me.d <= GAME.steering.roadEdge &&
    corridorsClosed(riders, me.s)
      ? (race.blockedFor ?? 0) + GAME.dt
      : 0;
  return { blockedFor, boxedIn: blockedFor + 1e-9 >= GAMBLE_BLOCK.stable };
}
