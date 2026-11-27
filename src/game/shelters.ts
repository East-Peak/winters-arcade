import { onRoad, shelterOf, type Shelter, type WindOnRoad } from '../sim';
import { realHeadingAt } from '../track/query';
import type { Track } from '../track/types';
import type { Race } from './types';

/** The wind on the road at race distance `s`: along it (head) and across it (cross). */
export function windAt(race: Race, track: Track, s: number): WindOnRoad {
  return onRoad(race.wind, realHeadingAt(track, s));
}

const cache = new WeakMap<Race, readonly Shelter[]>();

/**
 * Every rider's own shelter this step, in roster order, from that rider's road speed and the wind
 * where it is. Undefined in calm air (every box is today's), so calm races pay nothing and cannot
 * change. Remembered per race value: the rules and the computer riders ask for the same step.
 */
export function sheltersOf(race: Race, track: Track): readonly Shelter[] | undefined {
  if (race.wind.speed === 0) return undefined;
  let shelters = cache.get(race);
  if (!shelters) {
    shelters = race.riders.map((r) => {
      const { head, cross } = windAt(race, track, r.s);
      return shelterOf(r.v, head, cross);
    });
    cache.set(race, shelters);
  }
  return shelters;
}
