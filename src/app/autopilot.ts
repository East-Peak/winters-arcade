import { holdLaneSteer } from '../game/dynamics';
import type { Control, Race } from '../game/types';
import { sampleAt } from '../track';
import type { Track } from '../track/types';

/**
 * The demo rider behind the title screen: holds the lane, leans against the corners. A check aid
 * (`?probe&attack=<metres>`) makes it attack from that distance on: every boost lit, then push held,
 * so a screenshot can look at a move made by the player.
 */
export function autopilot(track: Track, race: Race, lane = 1.8, attackAt?: number): Control {
  const me = race.riders[0];
  if (!me) return { steer: 0, action: false };
  const { curvature } = sampleAt(track, me.s);
  const hold = holdLaneSteer(me.v, curvature);
  const steer = Math.max(-1, Math.min(1, (lane - me.d) * 1.6 + hold));
  if (attackAt !== undefined && me.s >= attackAt) return { steer, action: true, push: true };
  return { steer, action: false };
}

/**
 * The check aid's move (`?probe&attack=`): the player put 6 m in front of the leader, at the leader's speed,
 * holding three boosts, as the lab's lone move does. No player can do this; it is only so a screenshot can
 * look at a live move. Never used outside `?probe`.
 */
export function putInFront(race: Race): Race {
  const front = race.riders.slice(1).reduce((best, r) => (r.s > best.s ? r : best));
  return {
    ...race,
    riders: race.riders.map((r, i) =>
      i === 0 ? { ...r, s: front.s + 6, v: front.v, effort: { ...r.effort, matches: 3 } } : r,
    ),
  };
}
