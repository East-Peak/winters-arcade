import { SLICE_MARKS } from '../test/sliceMarks';
import { describe, expect, it } from 'vitest';
import { loadSliceTrack } from '../track';
import { GAME } from './config';
import { createRace } from './race';
import { chaseBoost, playerGaps, raceSituation, roadAhead } from './situation';
import type { Race, Rider } from './types';

const track = loadSliceTrack();

/** Riders placed by hand at speed 20 m/s unless stated; index 0 is the player. */
function at(positions: readonly (Partial<Rider> | number)[]): Race {
  const race = createRace(track);
  return {
    ...race,
    riders: race.riders.map((r, i) => {
      const p = positions[i];
      const patch = typeof p === 'number' ? { s: p } : (p ?? { s: 10 + i });
      return { ...r, v: 20, d: 1 + i * 0.4, ...patch };
    }),
  };
}

describe('raceSituation: riders who have finished are off the road', () => {
  const finished = (s: number): Partial<Rider> => ({ s, finishTime: 80 });

  it('leaves them out of the groups, the gaps and the "off the back" call', () => {
    const s = raceSituation(
      at([1000, finished(1990), finished(1995), finished(2000), 995, 900]),
      track,
    );
    expect(s.groups.reduce((n, g) => n + g.size, 0)).toBe(3);
    expect(s.ahead).toBeNull();
    expect(s.offTheBack).toBe(false);
  });

  it('still gives the gap to a rider who is still racing, and counts it in the right group', () => {
    const s = raceSituation(at([1000, finished(1990), 1100, 996, 990, 900]), track);
    expect(s.ahead?.size).toBe(1);
    expect(s.ahead?.seconds).toBeGreaterThan(0);
    expect(s.groups.flatMap((g) => g.riders.map((r) => r.kit))).not.toContain(1);
  });

  it('keeps the catch-up readout honest: the rider ahead is still a wheel to the rules', () => {
    // The rules (race.ts) chase the nearest wheel whoever it is, finished or not.
    const s = raceSituation(at([1000, finished(1200), 1000, 990, 980, 970]), track);
    expect(s.chase).toBeGreaterThan(1);
  });
});

describe('raceSituation: who is together, who is away, who is off the back', () => {
  it('clusters riders into groups by the gaps between consecutive wheels', () => {
    // Two up the road, three together (the player among them), one off the back.
    const s = raceSituation(at([1000, 1100, 1090, 1004, 996, 900]), track);
    expect(s.groups.map((g) => g.size)).toEqual([2, 3, 1]);
    expect(s.groups.map((g) => g.hasPlayer)).toEqual([false, true, false]);
    expect(s.groups[1]!.riders.map((r) => r.kit).sort()).toEqual([0, 3, 4]);
  });

  it('measures each group from the player in seconds at the player’s pace, front positive', () => {
    const s = raceSituation(at([1000, 1100, 1090, 1004, 996, 900]), track);
    // Nearest rider of the group ahead is 90 m up the road at 20 m/s.
    expect(s.groups[0]!.gap).toBeCloseTo(4.5, 6);
    expect(s.groups[1]!.gap).toBe(0);
    expect(s.groups[2]!.gap).toBeCloseTo(-5, 6);
  });

  it('gives the gap ahead and behind to the next groups, not to riders in your own group', () => {
    const s = raceSituation(at([1000, 1100, 1090, 1004, 996, 900]), track);
    // From the front of the player's group (1004) to the back of the group ahead (1090).
    expect(s.ahead?.seconds).toBeCloseTo(4.3, 6);
    expect(s.ahead?.size).toBe(2);
    // From the back of the player's group (996) to the front of the group behind (900).
    expect(s.behind?.seconds).toBeCloseTo(4.8, 6);
    expect(s.behind?.size).toBe(1);
  });

  it('has nothing ahead when the player’s group leads, and nothing behind when it is last', () => {
    const leading = raceSituation(at([1000, 995, 900, 890, 880, 870]), track);
    expect(leading.ahead).toBeNull();
    expect(leading.behind).not.toBeNull();
    const last = raceSituation(at([1000, 1100, 1105, 1110, 1115, 1120]), track);
    expect(last.behind).toBeNull();
    expect(last.ahead?.size).toBe(5);
  });

  it('says whether the gap ahead is closing or opening, from the two groups’ speeds', () => {
    const closing = raceSituation(
      at([{ s: 1000, v: 22 }, { s: 1100, v: 20 }, 1095, 900, 890, 880]),
      track,
    );
    expect(closing.ahead?.trend).toBe('closing');
    const opening = raceSituation(
      at([{ s: 1000, v: 18 }, { s: 1100, v: 20 }, 1095, 900, 890, 880]),
      track,
    );
    expect(opening.ahead?.trend).toBe('opening');
    const steady = raceSituation(
      at([{ s: 1000, v: 20 }, { s: 1100, v: 20.1 }, 1095, 900, 890, 880]),
      track,
    );
    expect(steady.ahead?.trend).toBe('steady');
  });

  it('calls it off the back when the player has lost the group ahead and is not leading', () => {
    expect(raceSituation(at([1000, 1100, 1095, 1090, 1085, 1080]), track).offTheBack).toBe(true);
    expect(raceSituation(at([1000, 1004, 1008, 1012, 1016, 1020]), track).offTheBack).toBe(false);
    expect(raceSituation(at([1000, 900, 895, 890, 885, 880]), track).offTheBack).toBe(false);
  });

  it('calls it away when the player’s group leads with a real gap', () => {
    expect(raceSituation(at([1000, 900, 895, 890, 885, 880]), track).away).toBe(true);
    expect(raceSituation(at([1000, 996, 992, 988, 984, 980]), track).away).toBe(false);
  });

  it('places the ref on the same scale, with whether he is watching', () => {
    const race = at([1000, 1004, 1008, 1012, 1016, 1020]);
    const s = raceSituation({ ...race, moto: { ...race.moto, s: 1050, watching: true } }, track);
    expect(s.moto.gap).toBeCloseTo(2.5, 6);
    expect(s.moto.watching).toBe(true);
  });

  it('orders riders within a group front first and carries their effort for the dots', () => {
    const s = raceSituation(at([1000, 1004, 996, 1002, 400, 300]), track);
    const group = s.groups.find((g) => g.hasPlayer)!;
    expect(group.riders.map((r) => r.kit)).toEqual([1, 3, 0, 2]);
    expect(group.riders.every((r) => ['cruising', 'working', 'rivet'].includes(r.effort))).toBe(
      true,
    );
  });
});

describe('chaseBoost: fair catch-up help', () => {
  it('is nothing in the bunch and grows with the gap to the wheel ahead, up to a cap', () => {
    expect(chaseBoost(0)).toBe(1);
    expect(chaseBoost(GAME.chase.from)).toBe(1);
    expect(chaseBoost(GAME.chase.from + 0.2)).toBeGreaterThan(1);
    expect(chaseBoost(GAME.chase.from + 0.4)).toBeGreaterThan(chaseBoost(GAME.chase.from + 0.2));
    expect(chaseBoost(60)).toBe(chaseBoost(12));
    // Strong enough to get a dropped rider back in a 90-second race (the descent is all drag,
    // so it has to be generous), and capped: never a free ride. The curve is a straight ramp
    // from nothing at `from` to the full bonus at `full`, and the bonus never adds more than
    // 120% to a rider's power.
    const { from, full, bonus } = GAME.chase;
    expect(chaseBoost(from - 0.01)).toBe(1);
    expect(chaseBoost((from + full) / 2)).toBeCloseTo(1 + bonus / 2, 12);
    expect(chaseBoost(full)).toBeCloseTo(1 + bonus, 12);
    expect(chaseBoost(60)).toBeLessThanOrEqual(2.2);
  });

  it('gives no help to a rider with nobody ahead', () => {
    expect(chaseBoost(null)).toBe(1);
  });
});

describe('roadAhead: the next stretch, coloured by how steep it is', () => {
  it('samples the road from the rider forward, with distances relative to the rider', () => {
    const road = roadAhead(track, 500, 400, 40);
    expect(road.points).toHaveLength(41);
    expect(road.points[0]!.ahead).toBe(0);
    expect(road.points.at(-1)!.ahead).toBe(400);
    expect(road.points[0]!.rise).toBe(0);
  });

  it('bands the gradient: flat, rolling, climbing, steep — and descending', () => {
    const road = roadAhead(track, 950, 400, 40);
    const bands = new Set(road.points.map((p) => p.band));
    // From the last ramp of the climb, over the summit, onto the descent.
    expect(bands.has('steep')).toBe(true);
    expect(bands.has('down')).toBe(true);
    for (const p of road.points)
      expect(['down', 'flat', 'rolling', 'climb', 'steep']).toContain(p.band);
  });

  it('reports the range of the rise so the drawing can fill its height', () => {
    const road = roadAhead(track, 600, 400, 40);
    expect(road.max).toBeGreaterThan(road.min);
    for (const p of road.points) {
      expect(p.rise).toBeGreaterThanOrEqual(road.min - 1e-9);
      expect(p.rise).toBeLessThanOrEqual(road.max + 1e-9);
    }
  });

  it('marks the landmarks that fall inside the window', () => {
    const road = roadAhead(track, 900, 400, 40);
    expect(road.marks).toContainEqual({ kind: 'kom', ahead: SLICE_MARKS.summit - 900 });
    expect(roadAhead(track, 1700, 400, 40).marks).toContainEqual({
      kind: 'finish',
      ahead: SLICE_MARKS.finish - 1700,
    });
    expect(roadAhead(track, 1200, 400, 40).marks).toEqual([]);
  });

  it('stops at the end of the course', () => {
    const road = roadAhead(track, 1900, 400, 40);
    expect(road.points.at(-1)!.ahead).toBeLessThanOrEqual(track.length - 1900 + 1e-9);
  });
});

describe('playerGaps: the chips, measured from the player', () => {
  // Player 1000, a lone chaser 0.9 s back (18 m at 20 m/s), then a bunch of four 1.3 s behind him.
  const race = at([1000, 982, 956, 955, 954, 953]);

  it('measures the behind chip from the player to the front of the group behind', () => {
    const { behind, ahead } = playerGaps(race);
    expect(ahead).toBeNull();
    expect(behind?.seconds).toBeCloseTo(2.2, 6);
    expect(behind?.size).toBe(4);
  });

  it('leaves the group-edge situation untouched, for banners and barks', () => {
    const s = raceSituation(race, track);
    expect(s.behind?.seconds).toBeCloseTo(1.3, 6);
    expect(s.groups.map((g) => g.size)).toEqual([2, 4]);
  });

  it('measures the ahead chip from the player to the back of the group ahead', () => {
    const { ahead, behind } = playerGaps(at([1000, 1030, 1032, 1034, 1036, 1038]));
    expect(behind).toBeNull();
    expect(ahead?.seconds).toBeCloseTo(1.5, 6);
    expect(ahead?.size).toBe(5);
  });

  it('has nothing when the player is alone in the race', () => {
    const solo = at([1000, 2000, 2001, 2002, 2003, 2004]);
    const g = playerGaps(solo);
    expect(g.behind).toBeNull();
    expect(g.ahead?.size).toBe(5);
  });
});
