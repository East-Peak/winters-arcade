import { describe, expect, it } from 'vitest';
import { scene } from '../game/testScene';
import type { Rider } from '../game/types';
import { loadTrack } from '../track';
import {
  createMoveTracker,
  fieldGap,
  FORM_GAP,
  FORM_WINDOW,
  LONE_MOVE,
  MEASURE_PLACES,
  END_GAP,
  placeMover,
} from './moveRider';
import { playRace } from './play';

const track = loadTrack('winters');

describe('placeMover', () => {
  const race = scene(
    [
      { s: 800, d: 1.8, v: 10, matches: 0 },
      { s: 830, d: 1.3, v: 14 },
      { s: 825, d: 2.2, v: 13 },
    ],
    [],
    track,
  );

  it('puts the lab rider `ahead` metres in front of the leader, at the leader speed, with the stated boosts', () => {
    const placed = placeMover(race, { at: 800, matches: 1, ahead: 6 });
    const me = placed.riders[0] as Rider;
    expect(me.s).toBeCloseTo(836, 9);
    expect(me.v).toBe(14);
    expect(me.effort.matches).toBe(1);
    expect(me.d).toBe(1.8);
  });

  it('in place: the rider is not moved at all, only given its boosts (an attack from wherever it is)', () => {
    const placed = placeMover(race, { at: 800, matches: 3, ahead: 6, inPlace: true });
    const me = placed.riders[0] as Rider;
    expect(me.s).toBe(800);
    expect(me.v).toBe(10);
    expect(me.d).toBe(1.8);
    expect(me.effort.matches).toBe(3);
    expect(placed.riders.slice(1)).toEqual(race.riders.slice(1));
  });

  it('leaves every other rider exactly as it was', () => {
    const placed = placeMover(race, { at: 800, matches: 1, ahead: 6 });
    expect(placed.riders.slice(1)).toEqual(race.riders.slice(1));
  });
});

describe('fieldGap', () => {
  it('is the seconds from the best-placed other rider to the lab rider, at that rider’s speed', () => {
    const race = scene(
      [
        { s: 1000, d: 1.8, v: 10 },
        { s: 950, d: 1.3, v: 10 },
        { s: 940, d: 2.2, v: 10 },
      ],
      [],
      track,
    );
    expect(fieldGap(race)).toBeCloseTo(5, 9);
  });
});

describe('the move tracker', () => {
  it('forms once the gap passes the forming gap, and is caught when it falls under the end gap', () => {
    const t = createMoveTracker();
    t.update(1, 0.5);
    expect(t.outcome()).toBe('pending');
    t.update(2, FORM_GAP + 0.1);
    t.update(3, 1.2);
    expect(t.outcome()).toBe('formed');
    t.update(4, END_GAP - 0.1);
    expect(t.outcome()).toBe('caught');
  });

  it('is hysteretic: a gap between the two thresholds neither forms nor ends a move', () => {
    const t = createMoveTracker();
    t.update(1, (FORM_GAP + END_GAP) / 2);
    expect(t.outcome()).toBe('pending');
    t.update(2, FORM_GAP + 0.1);
    t.update(3, (FORM_GAP + END_GAP) / 2);
    expect(t.outcome()).toBe('formed');
  });

  it('a caught move stays caught, whatever the gap does next', () => {
    const t = createMoveTracker();
    t.update(1, FORM_GAP + 1);
    t.update(2, 0.2);
    t.update(3, 9);
    expect(t.outcome()).toBe('caught');
  });

  it('never forming inside the window is "no move formed"', () => {
    const t = createMoveTracker();
    t.update(FORM_WINDOW + 1, 0.4);
    expect(t.outcome()).toBe('noMove');
  });

  it('at the line, a formed move stayed away, and a pending one ended before the measure', () => {
    const away = createMoveTracker();
    away.update(1, 3);
    expect(away.finish()).toBe('away');
    const early = createMoveTracker();
    early.update(1, 0.4);
    expect(early.finish()).toBe('raceEnded');
  });
});

describe('the lone move in a played race', () => {
  it('makes a real move on the opening flats: a boost lit, a gap opened', () => {
    const tracker = createMoveTracker();
    let moveTime: number | null = null;
    let stackEarly = 0;
    const record = playRace({
      seed: 3,
      persona: 'competent',
      course: 'winters',
      move: { at: MEASURE_PLACES.flats, ...LONE_MOVE },
      onStep: (_before, after) => {
        if (after.riders[0] && (after.riders[0] as Rider).s >= MEASURE_PLACES.flats) {
          moveTime ??= after.time;
          tracker.update(after.time - moveTime, fieldGap(after));
          if (after.time - moveTime < 2) {
            stackEarly = Math.max(stackEarly, (after.riders[0] as Rider).effort.stack);
          }
        }
      },
    });
    expect(record.moved).toBe(true);
    expect(stackEarly).toBe(LONE_MOVE.matches);
    expect(tracker.finish()).not.toBe('raceEnded');
  }, 60000);

  it('a race with no move asked for is unmoved', () => {
    const record = playRace({ seed: 3, persona: 'competent', course: 'winters', capSeconds: 5 });
    expect(record.moved).toBe(false);
  });
});
