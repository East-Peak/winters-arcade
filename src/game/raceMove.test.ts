import { describe, expect, it } from 'vitest';
import { loadTrack } from '../track';
import { courseDefinition } from '../track/courses';
import { NO_MOVE } from './move';
import { createRace, stepRace } from './race';
import { scene } from './testScene';
import type { Race } from './types';

const winters = loadTrack('winters');
const slice = loadTrack('slice');
const still = { steer: 0, action: false } as const;

function steps(race: Race, n: number, track = winters): Race {
  let r = race;
  for (let i = 0; i < n; i++) r = stepRace(r, still, track);
  return r;
}

/** Diesel clear of everyone by a hundred metres, on the opening flats of the full lap. */
const breakaway = () =>
  scene(
    [
      { s: 900, d: 1.8, v: 20 },
      { s: 1000, d: 1.3, v: 20 },
      { s: 905, d: 2.2, v: 20 },
      { s: 900, d: 1.6, v: 20 },
      { s: 895, d: 1.8, v: 20 },
      { s: 890, d: 2.4, v: 20 },
    ],
    [],
    winters,
  );

describe('the move, kept on the race', () => {
  it('a new race has no move', () => {
    expect(createRace(winters).move).toEqual(NO_MOVE);
  });

  it('advances once each whole second of race time, and not between', () => {
    const start = breakaway();
    const late = steps(start, 59);
    expect(late.move.tick).toBe(0);
    expect(late.move.move).toBeNull();
    const on = stepRace(late, still, winters);
    expect(on.move.tick).toBe(1);
    expect(on.move.move?.riders).toEqual(['diesel']);
    const next = steps(on, 59);
    expect(next.move).toBe(on.move);
    expect(stepRace(next, still, winters).move.tick).toBe(2);
  });

  it('is kept by the race, so the same race gives the same move', () => {
    const a = steps(breakaway(), 180);
    const b = steps(breakaway(), 180);
    expect(a.move).toEqual(b.move);
  });

  it('is only on a course that has tactics: the slice never has one', () => {
    expect(courseDefinition('winters').tactics).toBe(true);
    expect(courseDefinition('slice').tactics).toBeUndefined();
    const race = scene(
      [
        { s: 900, d: 1.8, v: 20 },
        { s: 1000, d: 1.3, v: 20 },
        { s: 905, d: 2.2, v: 20 },
        { s: 900, d: 1.6, v: 20 },
        { s: 895, d: 1.8, v: 20 },
        { s: 890, d: 2.4, v: 20 },
      ],
      [],
      slice,
    );
    expect(steps(race, 180, slice).move).toEqual(NO_MOVE);
  });

  it('changes nothing about how the riders ride', () => {
    const before = steps(breakaway(), 240);
    // the same riders ride the same on a course without the flag: only the state kept differs
    const noTactics = loadTrack('winters');
    const plain = { ...noTactics, course: { ...noTactics.course, tactics: false } };
    const a = steps(breakaway(), 240, plain);
    expect(a.riders).toEqual(before.riders);
    expect(a.move).toEqual(NO_MOVE);
  });
});
