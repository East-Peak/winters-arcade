import { describe, expect, it } from 'vitest';
import { loadTrack } from '../track';
import { raceCapSeconds, settleRace } from './race';
import { scene } from './testScene';
import type { Race } from './types';

const track = loadTrack('slice');

describe('the time cap on a played race', () => {
  it('is 400 seconds on the slice and scales with the length of the course', () => {
    expect(raceCapSeconds(loadTrack('slice').course)).toBe(400);
    expect(raceCapSeconds(loadTrack('winters').course)).toBe(1200);
  });
});

describe('settling reports every step it rides', () => {
  it('hands each step to a watcher, so the field’s ride to the line can be checked too', () => {
    const race = scene([
      { s: 1985, d: 1.8 },
      { s: 1900, d: 2.0, v: 17 },
    ]);
    const over: Race = {
      ...race,
      phase: 'finished',
      riders: race.riders.map((r, i) => (i === 0 ? { ...r, finishTime: 1 } : r)),
    };
    const steps: [number, number][] = [];
    const settled = settleRace(over, track, undefined, (before, after) =>
      steps.push([before.time, after.time]),
    );
    expect(steps.length).toBeGreaterThan(60);
    expect(steps.length).toBe(Math.round((settled.time - over.time) * 60));
    expect(steps[0]![0]).toBe(over.time);
  });
});

describe('settling the field after the race is over', () => {
  it('gives the rest of the bunch 240 seconds on the slice, and not a step more', () => {
    // A rider too weak to get to the line in any time at all, with the player already done.
    const race = scene([
      { s: 2000, d: 1.8 },
      { s: 0, d: 2.0, v: 5, profile: { strength: 0.01, drafts: false, takesBottle: false } },
    ]);
    const over: Race = {
      ...race,
      phase: 'finished',
      riders: race.riders.map((r, i) => (i === 0 ? { ...r, finishTime: 1 } : r)),
    };
    const settled = settleRace(over, track);
    expect(settled.riders[1]?.finishTime).toBeNull();
    expect(settled.time - over.time).toBeCloseTo(240, 6);
  });
});
