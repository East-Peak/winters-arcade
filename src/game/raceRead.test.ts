import { describe, expect, it } from 'vitest';
import { gapToGroup, gapToRider, GAP_MIN_SPEED, GROUP_GAP, readRace } from './raceRead';
import { scene, type Spot } from './testScene';
import type { Race } from './types';

/*
 * The neutral read of a race: every rider by a stable id, the groups by one rule, and the gap
 * between any two riders, none of it measured from the player.
 */

const spot = (s: number, v = 10, d = 1.8): Spot => ({ s, d, v });
const idsOf = (race: Race): string[] => race.riders.map((r) => r.profile.id);

describe('the neutral race read', () => {
  it('lists every rider front first, by id, with ties in roster order', () => {
    const race = scene([spot(50), spot(80), spot(80), spot(20)]);
    const [a, b, c, d] = idsOf(race) as [string, string, string, string];
    expect(readRace(race).riders.map((r) => r.id)).toEqual([b, c, a, d]);
    expect(readRace(race).riders.map((r) => r.index)).toEqual([1, 2, 0, 3]);
  });

  it('keeps a rider who has finished in the list, but in no group', () => {
    const race = scene([spot(50), spot(52), spot(54)]);
    const done = {
      ...race,
      riders: race.riders.map((r, i) => (i === 2 ? { ...r, finishTime: 9 } : r)),
    };
    const read = readRace(done);
    expect(read.riders.find((r) => r.index === 2)).toMatchObject({ finished: true, group: null });
    expect(read.groups).toHaveLength(1);
    expect(read.groups[0]?.riders).toHaveLength(2);
  });

  it('puts riders in one group while each is within a second of the wheel ahead, at its own speed', () => {
    // 10 m/s: a second is 10 m. 100, 91, 82 chain together; 60 is 22 s... 2.2 s back: a new group.
    const race = scene([spot(100), spot(91), spot(82), spot(60)]);
    const read = readRace(race);
    expect(read.groups.map((g) => g.riders.length)).toEqual([3, 1]);
    expect(GROUP_GAP).toBe(1);
  });

  it("measures each pair at the rear rider's own speed, so a fast rider a little back is still on", () => {
    // 15 m back is 0.6 s at 25 m/s but 3 s at 5 m/s.
    const fast = readRace(scene([spot(100, 10), spot(85, 25)]));
    expect(fast.groups).toHaveLength(1);
    const slow = readRace(scene([spot(100, 10), spot(85, 5)]));
    expect(slow.groups).toHaveLength(2);
  });

  it('is the same whoever the player is', () => {
    const race = scene([spot(100), spot(95), spot(60), spot(20)]);
    const swapped: Race = {
      ...race,
      riders: race.riders.map((r, i) => ({ ...r, isPlayer: i === 3 })),
    };
    const strip = (read: ReturnType<typeof readRace>) =>
      read.riders.map(({ id, s, v, finished, group }) => ({ id, s, v, finished, group }));
    expect(strip(readRace(swapped))).toEqual(strip(readRace(race)));
    expect(readRace(swapped).groups).toEqual(readRace(race).groups);
  });
});

describe('the gap from one rider to another', () => {
  const race = scene([spot(100, 20), spot(150, 10), spot(40, 10)]);
  const [a, b, c] = idsOf(race) as [string, string, string];
  const read = readRace(race);

  it("is seconds at the first rider's own speed: positive up the road, negative behind", () => {
    expect(gapToRider(read, a, b)).toBe(50 / 20);
    expect(gapToRider(read, b, a)).toBe(-50 / 10);
    expect(gapToRider(read, a, a)).toBe(0);
    expect(gapToRider(read, a, c)).toBe(-60 / 20);
  });

  it('reads a near-stop at no less than the floor speed', () => {
    const crawl = readRace(scene([spot(100, 1), spot(150, 10)]));
    const [x, y] = idsOf(scene([spot(100, 1), spot(150, 10)])) as [string, string];
    expect(gapToRider(crawl, x, y)).toBe(50 / GAP_MIN_SPEED);
  });

  it("to a group is the gap to the group's nearest rider, and zero from inside it", () => {
    const groups = readRace(scene([spot(100, 10), spot(95, 10), spot(40, 10), spot(30, 10)]));
    const ids = idsOf(scene([spot(100, 10), spot(95, 10), spot(40, 10), spot(30, 10)]));
    const up = groups.riders.find((r) => r.id === ids[0])?.group as number;
    const down = groups.riders.find((r) => r.id === ids[2])?.group as number;
    expect(gapToGroup(groups, ids[1] as string, up)).toBe(0);
    // From the rider at 95 to the group at 40/30: the nearest is the one at 40.
    expect(gapToGroup(groups, ids[1] as string, down)).toBe(-55 / 10);
    // From the rider at 30 up to the front group: nearest is 95.
    expect(gapToGroup(groups, ids[3] as string, up)).toBe(65 / 10);
  });

  it('refuses a rider it does not know', () => {
    expect(() => gapToRider(read, 'nobody', a)).toThrow(/nobody/);
  });
});
