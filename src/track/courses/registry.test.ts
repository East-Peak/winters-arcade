import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { raceDistance } from '../course';
import {
  COURSE_IDS,
  COURSES_WITH_TARGETS,
  courseTune,
  courseDefinition,
  lapChoices,
  loadTrack,
  PICKER_ORDER,
} from '.';

describe('the course registry', () => {
  it('lists the courses, each definition carrying its own id', () => {
    expect(COURSE_IDS).toEqual(['slice', 'winters', 'berkeley', 'pescadero']);
    for (const id of COURSE_IDS) expect(courseDefinition(id).id).toBe(id);
  });

  it('builds a track for a course id, and the track knows its course', () => {
    const track = loadTrack('slice');
    expect(track.course).toBe(courseDefinition('slice'));
    expect(track.length).toBe(2000);
  });

  it('names the courses the balance targets are set for: all but Berkeley, which can still be named', () => {
    expect(COURSES_WITH_TARGETS).toEqual(['slice', 'winters']);
    for (const id of COURSES_WITH_TARGETS) expect(COURSE_IDS).toContain(id);
    expect(COURSE_IDS).toContain('berkeley');
  });

  it('offers every course on the title once, the full lap first', () => {
    expect([...PICKER_ORDER].sort()).toEqual([...COURSE_IDS].sort());
    expect(PICKER_ORDER[0]).toBe('winters');
  });

  it('offers a circuit over one, two or three laps, and a road that does not close over one', () => {
    expect(lapChoices('winters')).toEqual([1, 2, 3]);
    expect(lapChoices('slice')).toEqual([1]);
  });

  it('gives the course as it is for one lap, and the same course with more laps when asked', () => {
    expect(courseDefinition('winters', 1)).toBe(courseDefinition('winters'));
    const three = courseDefinition('winters', 3);
    expect(three.laps).toBe(3);
    // Two whole laps, then the third to the line (5540 m of its 6000).
    expect(raceDistance(three)).toBe(2 * 6000 + 5540);
    expect({ ...three, laps: 1 }).toEqual({ ...courseDefinition('winters') });
    expect(Object.isFrozen(three)).toBe(true);
    // The same object each time: the game keys what it remembers of a course by it.
    expect(courseDefinition('winters', 3)).toBe(three);
  });

  it('builds the track of a race of several laps on the very same road', () => {
    const two = loadTrack('winters', 2);
    expect(two.course).toBe(courseDefinition('winters', 2));
    expect(two.samples).toEqual(loadTrack('winters').samples);
  });

  it('refuses laps a course does not offer', () => {
    expect(() => courseDefinition('slice', 2)).toThrow(/2 laps/);
    expect(() => courseDefinition('winters', 4)).toThrow(/4 laps/);
    expect(() => courseDefinition('winters', 1.5)).toThrow(/laps/);
  });

  it('refuses an id it does not know', () => {
    expect(() => courseDefinition('nowhere' as never)).toThrow(/unknown course/);
  });
});

/** Nothing outside src/track/courses names a course's constant or a slice-only loader. */
describe('course names stay inside the registry', () => {
  const root = join(__dirname, '..', '..');
  const files = (dir: string): string[] =>
    readdirSync(dir).flatMap((name) => {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) return files(path);
      return /\.(ts|mjs)$/.test(name) ? [path] : [];
    });
  const outside = files(root).filter((f) => !f.includes(join('track', 'courses')));

  it('has no SLICE_COURSE, WINTERS_COURSE or loadSliceTrack outside it', () => {
    const offenders = outside.filter((f) =>
      /SLICE_COURSE|WINTERS_COURSE|loadSliceTrack|\bsliceTrack\b/.test(readFileSync(f, 'utf8')),
    );
    expect(offenders.map((f) => f.slice(root.length))).toEqual([]);
  });
});

describe('the tune of each course', () => {
  it('is tune a for Winters and Cantelow as ever, tune b for Berkeley, and not in the course data', () => {
    expect((['winters', 'slice', 'berkeley'] as const).map((id) => courseTune(id))).toEqual([
      'a',
      'a',
      'b',
    ]);
    for (const id of COURSE_IDS) expect(Object.keys(courseDefinition(id))).not.toContain('tune');
  });
});
