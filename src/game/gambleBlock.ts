import { GAME } from './config';
import { clamp, holdLaneSteer } from './dynamics';
import type { Control, Race, Rider } from './types';
import { sampleAt } from '../track/query';
import type { Track } from '../track';
import { TUNING } from '../sim';

/** Experimental only: no shared race tuning changes. */
export const GAMBLE_BLOCK = {
  lanes: [0.1, 0.9, 1.7, 2.5, 3.3],
  hold: 3.5,
  assemble: 4,
  cooldown: 65,
  maxEpisodes: 2,
  nearby: 14,
  depth: 6,
  stable: 0.3,
  pace: 0.85,
} as const;
export interface Formation {
  readonly slots: readonly { index: number; d: number }[];
  readonly started: number;
  readonly heldAt: number | null;
  readonly nextAt: number;
  readonly episodes: number;
  readonly s: number;
  readonly pace: number;
}
const empty = (): Formation => ({
  slots: [],
  started: 0,
  heldAt: null,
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

export function stepFormation(race: Race): Formation | undefined {
  if (race.refRule !== 'gamble') return undefined;
  const prev = race.formation ?? empty();
  const blocking = race.allocation.roles.some((r) => r === 'block');
  if (prev.slots.length) {
    const heldAt = assembled(race, prev.slots) ? (prev.heldAt ?? race.time) : null;
    const expired =
      heldAt === null
        ? race.time - prev.started >= GAMBLE_BLOCK.assemble
        : race.time - heldAt >= GAMBLE_BLOCK.hold;
    if (!blocking || expired || prev.slots.some((s) => race.riders[s.index]!.finishTime !== null))
      return { ...prev, slots: [], nextAt: race.time + GAMBLE_BLOCK.cooldown };
    return { ...prev, heldAt, s: prev.s + prev.pace * GAME.dt };
  }
  const me = race.riders[0]!;
  if (!blocking || race.time < prev.nextAt || prev.episodes >= GAMBLE_BLOCK.maxEpisodes)
    return prev;
  const nearby = race.riders
    .map((r, index) => ({ r, index }))
    .filter(
      ({ r, index }) =>
        index > 0 &&
        !race.allocation.members[index] &&
        r.finishTime === null &&
        !r.penalty.disqualified &&
        r.s - me.s >= GAME.bump.length &&
        r.s - me.s <= GAMBLE_BLOCK.nearby,
    );
  if (nearby.length < GAMBLE_BLOCK.lanes.length) return prev;
  const selected = nearby.sort((a, b) => a.r.s - b.r.s).slice(0, GAMBLE_BLOCK.lanes.length);
  if (selected.at(-1)!.r.s - selected[0]!.r.s > GAMBLE_BLOCK.depth) return prev;
  selected.sort((a, b) => a.r.d - b.r.d || a.index - b.index);
  const slots = selected.map(({ index }, i) => ({ index, d: GAMBLE_BLOCK.lanes[i]! }));
  return {
    slots,
    started: race.time,
    heldAt: assembled(race, slots) ? race.time : null,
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
  return {
    steer: clamp((slot.d - r.d) * 1.8 + holdLaneSteer(r.v, bend), -1, 1),
    action: false,
    ease: r.s > f.s + 0.3 || (r.s >= f.s - 0.3 && r.v > f.pace + 0.15),
    push: r.s < f.s - 0.6,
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
