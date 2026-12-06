import { describe, expect, it } from 'vitest';
import { GAME } from '../game/config';
import { createRace } from '../game/race';
import { sixRiders } from '../game/testScene';
import type { Race, Rider } from '../game/types';
import { loadTrack } from '../track';
import { dropPlayer, droppedGroupGap } from './drop';

const track = loadTrack('slice');

/** A race with every rider placed by hand: `at[i]` = [s, d, v]. */
function placed(at: readonly (readonly [number, number, number])[]): Race {
  const race = createRace(track, sixRiders(track));
  return {
    ...race,
    riders: race.riders.map((r, i) => {
      const [s, d, v] = at[i] as readonly [number, number, number];
      return { ...r, s, d, v } as Rider;
    }),
  };
}

describe('dropPlayer', () => {
  // The player (index 0) mid-bunch at 10 m/s; tail rider (index 5) is 25 m back of the front.
  const bunch = placed([
    [520, 1.8, 10],
    [540, 1.3, 10],
    [535, 2.2, 10],
    [530, 1.6, 10],
    [525, 2.4, 10],
    [515, 1.0, 10],
  ]);

  it('puts the player X seconds behind the tail of their own group, at the tail speed', () => {
    const moved = dropPlayer(bunch, track, 4);
    const player = moved.race.riders[0] as Rider;
    expect(player.s).toBeCloseTo(515 - 4 * 10, 6);
    expect(player.v).toBe(10);
    expect(player.d).toBe(1.8);
    expect(moved.groupSize).toBe(6);
    expect(moved.reference.kind).toBe('own');
    expect(moved.reference.riders.sort()).toEqual([1, 2, 3, 4, 5]);
    expect(moved.gapSeconds).toBeCloseTo(4, 9);
  });

  it('when the player is the tail of the group they drop X s from their own position', () => {
    const racing = placed([
      [505, 1.8, 10],
      [540, 1.3, 10],
      [535, 2.2, 10],
      [530, 1.6, 10],
      [525, 2.4, 10],
      [510, 1.0, 10],
    ]);
    const moved = dropPlayer(racing, track, 2);
    expect((moved.race.riders[0] as Rider).s).toBeCloseTo(505 - 20, 6);
  });

  it('slides back off another rider rather than landing on top of them', () => {
    // a second group sits where the drop would land (player lane 1.8, rider at 1.9)
    const crowded = placed([
      [520, 1.8, 10],
      [540, 1.3, 10],
      [535, 2.2, 10],
      [530, 1.6, 10],
      [525, 2.4, 10],
      [515, 1.0, 10],
    ]);
    const moved = dropPlayer(
      {
        ...crowded,
        riders: crowded.riders.map((r, i) => (i === 4 ? { ...r, s: 515 - 4 * 10, d: 1.9 } : r)),
      },
      track,
      4,
    );
    const player = moved.race.riders[0] as Rider;
    const gaps = moved.race.riders.slice(1).map((r) => Math.abs(r.s - player.s));
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(GAME.bump.length);
  });

  it('a player already alone is measured against the nearest group ahead', () => {
    const alone = placed([
      [400, 1.8, 10],
      [540, 1.3, 10],
      [535, 2.2, 10],
      [530, 1.6, 10],
      [525, 2.4, 10],
      [515, 1.0, 10],
    ]);
    const moved = dropPlayer(alone, track, 2);
    expect(moved.groupSize).toBe(1);
    expect(moved.reference.kind).toBe('ahead');
    expect(moved.reference.riders.sort()).toEqual([1, 2, 3, 4, 5]);
  });
});

describe('droppedGroupGap', () => {
  it('is the player total minus the median of the group members, floored at 0', () => {
    expect(droppedGroupGap(90, [84, 85, 86])).toBeCloseTo(5);
    expect(droppedGroupGap(90, [84, 86])).toBeCloseTo(5);
    expect(droppedGroupGap(80, [84, 85, 86])).toBe(0);
  });

  it('is null for a disqualified player, who is never back', () => {
    expect(droppedGroupGap(null, [84, 85])).toBeNull();
  });
});
