import { describe, expect, it } from 'vitest';
import { GAME } from '../game/config';
import { createRace } from '../game/race';
import { sixRiders } from '../game/testScene';
import type { Race, Rider } from '../game/types';
import { loadTrack } from '../track';
import {
  dropPlayer,
  droppedGroupGap,
  RECOVERY_MARGIN,
  recoveredToRear,
  rearOfGroupTime,
  rearRank,
} from './drop';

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

describe('rearRank: the 1-based rank of the lower-80th-percentile reference finisher', () => {
  it('is 1 + floor(0.8 * (n - 1))', () => {
    expect(rearRank(2)).toBe(1);
    expect(rearRank(3)).toBe(2);
    expect(rearRank(5)).toBe(4);
    expect(rearRank(6)).toBe(5);
    expect(rearRank(11)).toBe(9);
  });
});

describe('rearOfGroupTime', () => {
  it('picks the time at that rank of the sorted reference finish times', () => {
    expect(rearOfGroupTime([90, 80])).toBe(80);
    expect(rearOfGroupTime([83, 80, 81])).toBe(81);
    expect(rearOfGroupTime([84, 80, 81, 82, 83])).toBe(83);
    expect(rearOfGroupTime([80, 81, 82, 83, 84, 85])).toBe(84);
    expect(rearOfGroupTime(Array.from({ length: 11 }, (_, i) => 80 + i))).toBe(88);
  });

  it('is not moved by one very late straggler', () => {
    expect(rearOfGroupTime([80, 81, 82, 83, 400])).toBe(83);
  });

  it('is null with fewer than two valid finishers', () => {
    expect(rearOfGroupTime([])).toBeNull();
    expect(rearOfGroupTime([80])).toBeNull();
  });

  it('ignores DQ and DNF times (null, NaN, Infinity)', () => {
    expect(rearOfGroupTime([80, null, 82, Number.NaN, Infinity, 81])).toBe(81);
    expect(rearOfGroupTime([80, null, Infinity])).toBeNull();
  });
});

describe('recoveredToRear', () => {
  const group = [80, 81, 82, 83, 84];
  it('is true for a legal finish no later than the rear time plus the margin', () => {
    expect(RECOVERY_MARGIN).toBe(1.5);
    expect(recoveredToRear(83 + RECOVERY_MARGIN, group)).toBe(true);
    expect(recoveredToRear(83 + RECOVERY_MARGIN + 0.01, group)).toBe(false);
    expect(recoveredToRear(70, group)).toBe(true);
  });

  it('is never true for a disqualified player, or a reference of fewer than two', () => {
    expect(recoveredToRear(null, group)).toBe(false);
    expect(recoveredToRear(Number.NaN, group)).toBe(false);
    expect(recoveredToRear(80, [80])).toBe(false);
    expect(recoveredToRear(80, [])).toBe(false);
  });

  it('one straggler in the reference does not let a far-back rider pass', () => {
    expect(recoveredToRear(120, [80, 81, 82, 83, 400])).toBe(false);
  });
});
