import { holdLaneSteer } from '../game/dynamics';
import type { Control, Race } from '../game/types';
import { sampleAt } from '../track';
import type { Track } from '../track/types';

/** The demo rider behind the title screen: holds the lane, leans against the corners. */
export function autopilot(track: Track, race: Race, lane = 1.8): Control {
  const me = race.riders[0];
  if (!me) return { steer: 0, action: false };
  const { curvature } = sampleAt(track, me.s);
  const hold = holdLaneSteer(me.v, curvature);
  return { steer: Math.max(-1, Math.min(1, (lane - me.d) * 1.6 + hold)), action: false };
}
