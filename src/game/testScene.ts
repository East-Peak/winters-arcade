import { loadTrack, type Track } from '../track';
import { createRace } from './race';
import { rosterFor, type RiderProfile } from './roster';
import type { Race } from './types';

/** Where a rider is in a constructed race, and how it differs from its roster profile. */
export interface Spot {
  readonly s: number;
  readonly d: number;
  readonly v?: number;
  readonly matches?: number;
  readonly profile?: Partial<RiderProfile>;
}

/**
 * A race built by hand for a rule test: riders in roster order (the first spot is the player)
 * at exactly these places, with only these pick-ups on the road (on the slice, or the `track` given). Everything else is as at the
 * start of the real race.
 */
export function scene(
  spots: readonly Spot[],
  pickups: readonly { s: number; d: number }[] = [],
  track: Track = loadTrack('slice'),
): Race {
  const shipped = rosterFor(track.course);
  const roster = spots.map((spot, i) => ({ ...(shipped[i] as RiderProfile), ...spot.profile }));
  const race = createRace(track, roster);
  return {
    ...race,
    riders: race.riders.map((r, i) => {
      const spot = spots[i] as Spot;
      return {
        ...r,
        s: spot.s,
        d: spot.d,
        v: spot.v ?? r.v,
        effort: { ...r.effort, matches: spot.matches ?? r.effort.matches },
      };
    }),
    pickups: pickups.map((p, i) => ({ ...p, id: `cup-${i + 1}`, taken: false, readyAt: 0 })),
  };
}
