import { SLICE_MARKS } from '../test/sliceMarks';
import { describe, expect, it } from 'vitest';
import { firstOccurrence, loadTrack } from '../track';
import { GAME } from './config';
import { stepRace } from './race';
import { scene } from './testScene';
import type { Race, RaceEvent } from './types';

/*
 * What happens when two riders are level. Each test builds a race by hand where the rule
 * decides, checks the situation is really a tie, and pins what the game does today: the lower
 * roster index wins a tie for a prize and is the one ridden through, and the higher index gives
 * way. A refactor that changes any of these changes how a race is decided.
 */

const slice = loadTrack('slice');
// A straight road: with no bend, where a rider rides across it makes no difference to how far
// the rider gets, so riders set level stay exactly level.
const track = { ...slice, samples: slice.samples.map((s) => ({ ...s, curvature: 0 })) };
const SUMMIT = SLICE_MARKS.summit;
const PLAYER_FAR_BACK = { s: 5, d: 1.8 };
// Two riders with nothing to tell them apart but where they are.
const twin = { strength: 1, drafts: false, takesBottle: false, attacksAt: [] };
const still = { steer: 0, action: false };

const step = (race: Race): Race => stepRace(race, still, track);
const types = (events: readonly RaceEvent[], rider: number): string[] =>
  events.flatMap((e) => ('rider' in e && e.rider === rider ? [e.type] : []));

describe('a tie for the KOM', () => {
  it('goes to the lower roster index', () => {
    const race = scene([
      PLAYER_FAR_BACK,
      { s: SUMMIT - 0.1, d: 1.0, v: 12, profile: twin },
      { s: SUMMIT - 0.1, d: 3.0, v: 12, profile: twin },
    ]);
    const after = step(race);
    const [, a, b] = after.riders;
    // Both really did cross the summit at the very same moment.
    expect(a?.s).toBe(b?.s);
    expect(a?.s).toBeGreaterThan(SUMMIT);
    expect(after.events.filter((e) => e.type === 'kom')).toEqual([
      { type: 'kom', rider: 1, boost: true, occurrence: 'summit#0' },
    ]);
  });
});

describe('a tie for a prime', () => {
  it('goes to the lower roster index', () => {
    const full = loadTrack('winters');
    const road = { ...full, samples: full.samples.map((s) => ({ ...s, curvature: 0 })) };
    const line = firstOccurrence(road.course, 'prime').at;
    const race = scene(
      [
        PLAYER_FAR_BACK,
        { s: line - 0.1, d: 1.0, v: 12, matches: 2, profile: twin },
        { s: line - 0.1, d: 3.0, v: 12, matches: 2, profile: twin },
      ],
      [],
      road,
    );
    const after = stepRace(race, still, road);
    const [, a, b] = after.riders;
    // Both really did cross the line at the very same moment.
    expect(a?.s).toBe(b?.s);
    expect(a?.s).toBeGreaterThan(line);
    expect(after.events.filter((e) => e.type === 'prime')).toEqual([
      { type: 'prime', rider: 1, boost: true, occurrence: 'prime-flats#0' },
    ]);
    expect(a?.effort.matches).toBe(3);
    expect(b?.effort.matches).toBe(2);
  });
});

describe('a tie for a pick-up', () => {
  it('goes to the lower roster index', () => {
    const race = scene(
      [
        PLAYER_FAR_BACK,
        { s: 300, d: 2.0, v: 12, profile: twin },
        { s: 300, d: 2.7, v: 12, profile: twin },
        // Someone leads up the road: the rider leading the race leaves the cups.
        { s: 400, d: 0.5, v: 12 },
      ],
      [{ s: 302, d: 2.35 }],
    );
    const after = step(race);
    const [, a, b] = after.riders;
    expect(a?.s).toBe(b?.s);
    // Both are within reach of it.
    for (const r of [a, b]) {
      expect(Math.abs(302 - (r?.s ?? 0))).toBeLessThanOrEqual(GAME.pickups.reach.along);
      expect(Math.abs(2.35 - (r?.d ?? 0))).toBeLessThanOrEqual(GAME.pickups.reach.across);
    }
    expect(after.events.filter((e) => e.type === 'pickup')).toEqual([
      { type: 'pickup', index: 0, rider: 1, occurrence: 'cup-1#0' },
    ]);
  });
});

describe("two riders level and in each other's way", () => {
  it('hold up the higher roster index: the other is ridden through', () => {
    const race = scene([
      PLAYER_FAR_BACK,
      { s: 300, d: 2.0, v: 12, profile: twin },
      { s: 300, d: 2.2, v: 12, profile: twin },
    ]);
    const after = step(race);
    const [, a, b] = after.riders;
    expect((a?.s ?? 0) - 300).toBeGreaterThan(0.1);
    expect(b?.s).toBe(300);
    // …and it is not stopped dead: it keeps the lesser of its speed and the wheel's.
    expect(b?.v).toBeCloseTo(Math.min(b?.v ?? 0, a?.v ?? 0), 9);
    expect(b?.v).toBeGreaterThan(11);
  });

  it('make the higher roster index give way when both steer into the same gap', () => {
    // Clear of each other across the road at 0.6 m, each steering toward the other's side.
    const race = scene([
      PLAYER_FAR_BACK,
      { s: 300, d: 1.4, v: 12, profile: { ...twin, lane: 3 } },
      { s: 300, d: 2.0, v: 12, profile: { ...twin, lane: 0.8 } },
    ]);
    const after = step(race);
    const [, a, b] = after.riders;
    // The merge was refused: both keep the line they had.
    expect(a?.d).toBe(1.4);
    expect(b?.d).toBe(2.0);
    // …and one of them gave way, by the gentle rate between AI riders.
    expect((a?.v ?? 0) - (b?.v ?? 0)).toBeCloseTo(GAME.bump.yieldAmongAi * GAME.dt, 6);
  });
});

describe('events of one rider in one step', () => {
  it('put the bottle before the wind-up', () => {
    const race = scene([
      PLAYER_FAR_BACK,
      { s: 125, d: 2.5, v: 17, profile: { takesBottle: true, attacksAt: [125] } },
    ]);
    expect(types(step(race).events, 1)).toEqual(['grab', 'windUp']);
  });

  it('put the wind-up before the crash', () => {
    const race = scene([
      PLAYER_FAR_BACK,
      { s: 1300, d: 4.3, v: 20, profile: { attacksAt: [1000] } },
    ]);
    expect(types(step(race).events, 1)).toEqual(['windUp', 'crash']);
  });
});
