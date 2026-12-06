import { describe, expect, it } from 'vitest';
import { loopTrack } from '../test/loopCourse';
import { loadTrack } from '../track/courses';
import { bottleNow, probeCourse, probeState } from './probe';
import { createRace } from './race';
import type { Race, Rider } from './types';

describe('the course on the probe', () => {
  it('is the slice’s set pieces, in race distance, each under its occurrence name', () => {
    const slice = probeCourse(loadTrack('slice'));
    expect(slice).toEqual({
      laps: 1,
      lapLength: 2000,
      // The race is the way to the line (15 m short of the lap's end), not the whole lap.
      raceDistance: 1985,
      feeds: [{ id: 'feed#0', start: 0, handUp: 150, end: 300 }],
      koms: [{ id: 'summit#0', at: 1100 }],
      kites: [{ id: 'kite#0', at: 1585 }],
      finish: { id: 'finish#0', at: 1985 },
    });
  });

  it('lists every lap’s showing of a two-lap course, the finish and kite on the last lap only', () => {
    const two = probeCourse(loopTrack(2));
    expect(two.raceDistance).toBe(790);
    expect(two.feeds.map((f) => f.id)).toEqual(['feed-a#0', 'feed-b#0', 'feed-a#1', 'feed-b#1']);
    expect(two.koms.map((k) => k.at)).toEqual([120, 330, 520, 730]);
    expect(two.kites).toEqual([{ id: 'kite#1', at: 700 }]);
    expect(two.finish).toEqual({ id: 'finish#1', at: 790 });
  });
});

describe('the bottle flag on the probe', () => {
  const track = loopTrack(2);
  const at = (s: number, bottlesTaken: string[]): Rider => ({
    ...(createRace(track).riders[0] as Rider),
    s,
    bottlesTaken,
  });

  it('is about the feed zone the rider is in or has last passed', () => {
    expect(bottleNow(at(20, []), track.course)).toBe(false);
    expect(bottleNow(at(20, ['feed-a#0']), track.course)).toBe(true);
    // Past the first zone, into the second: the first one's bottle no longer counts.
    expect(bottleNow(at(210, ['feed-a#0']), track.course)).toBe(false);
    expect(bottleNow(at(210, ['feed-a#0', 'feed-b#0']), track.course)).toBe(true);
    // Lap two's first zone starts afresh.
    expect(bottleNow(at(415, ['feed-a#0', 'feed-b#0']), track.course)).toBe(false);
  });

  it('counts a rider not yet at the first zone against the first', () => {
    expect(bottleNow(at(-3, ['feed-a#0']), track.course)).toBe(true);
  });
});

describe('the whole probe', () => {
  it('keeps the fields the checks have always read, and adds the course and the bottles', () => {
    const track = loadTrack('slice');
    const race: Race = createRace(track);
    const state = probeState('racing', race, track, probeCourse(track));
    expect(Object.keys(state)).toEqual([
      'mode',
      'time',
      's',
      'd',
      'busts',
      'phase',
      'action',
      'course',
      'moto',
      'pickups',
      'riders',
      'screen',
      'paused',
      'audioPaused',
      'courseId',
    ]);
    expect(state.courseId).toBe('slice');
    expect(
      probeState(
        'racing',
        createRace(loadTrack('winters')),
        loadTrack('winters'),
        probeCourse(loadTrack('winters')),
      ).courseId,
    ).toBe('winters');
    expect(Object.keys(state.riders[0] as object)).toContain('bottleTaken');
    expect(Object.keys(state.riders[0] as object)).toContain('bottlesTaken');
    // Pickups are on the lap (a lap position); riders are in race distance.
    expect(state.pickups[0]).toEqual({ s: 430, d: 2.6, taken: false });
  });

  it('says which screen it is on and whether the race is held; mode keeps its three words', () => {
    const track = loadTrack('slice');
    const race: Race = createRace(track);
    const course = probeCourse(track);
    const held = probeState('racing', race, track, course, 'paused');
    expect([held.mode, held.screen, held.paused]).toEqual(['racing', 'paused', true]);
    const going = probeState('racing', race, track, course, 'racing');
    expect([going.screen, going.paused]).toEqual(['racing', false]);
    // Called the old way, the screen is the mode.
    expect(probeState('title', race, track, course).screen).toBe('title');
    expect(probeState('racing', race, track, course, 'racing', true).audioPaused).toBe(true);
    expect(probeState('racing', race, track, course).audioPaused).toBe(false);
  });
});
