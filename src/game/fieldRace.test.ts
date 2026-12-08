import { describe, expect, it } from 'vitest';
import { sixRiders } from './testScene';
import { loadTrack } from '../track';
import { fieldPlan } from './field';
import { gridSpot } from './grid';
import { createRace } from './race';
import { rosterFor } from './roster';

describe('a race with a bigger field', () => {
  it.each([12, 20])(
    'starts %i riders on the grid, nobody behind the line, the player first in the list',
    (n) => {
      for (const id of ['winters', 'slice'] as const) {
        const track = loadTrack(id);
        const race = createRace(track, rosterFor(track.course, fieldPlan(n)));
        expect(race.riders).toHaveLength(n);
        expect(race.riders[0]?.isPlayer).toBe(true);
        expect(race.riders.filter((r) => r.isPlayer)).toHaveLength(1);
        for (const rider of race.riders) {
          const spot = gridSpot(rider.profile.slot, n, track.course.start);
          expect(rider.s, rider.profile.id).toBe(spot.s);
          expect(rider.d, rider.profile.id).toBe(spot.d);
          expect(rider.s, rider.profile.id).toBeGreaterThanOrEqual(0);
        }
      }
    },
  );

  it('starts the six where they always did', () => {
    const track = loadTrack('winters');
    const { leaderS, rowGap } = track.course.start;
    for (const rider of createRace(track, sixRiders(track)).riders) {
      expect(rider.s).toBe(leaderS - rider.profile.slot * rowGap);
      expect(rider.d).toBe(rider.profile.slot % 2 === 0 ? 1.3 : 2.3);
    }
  });
});
