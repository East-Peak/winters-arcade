import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { COURSE_IDS, courseDefinition, loadTrack, PICKER_ORDER } from '.';

describe('the course registry', () => {
  it('lists the courses, each definition carrying its own id', () => {
    expect(COURSE_IDS).toEqual(['slice', 'winters']);
    for (const id of COURSE_IDS) expect(courseDefinition(id).id).toBe(id);
  });

  it('builds a track for a course id, and the track knows its course', () => {
    const track = loadTrack('slice');
    expect(track.course).toBe(courseDefinition('slice'));
    expect(track.length).toBe(2000);
  });

  it('offers every course on the title once, the full lap first', () => {
    expect([...PICKER_ORDER].sort()).toEqual([...COURSE_IDS].sort());
    expect(PICKER_ORDER[0]).toBe('winters');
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
