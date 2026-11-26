import { describe, expect, it } from 'vitest';
import {
  climbSampleFrom,
  courseFromProbe,
  expectedDistanceLabel,
  firstKomAt,
} from '../scripts/lib/course.mjs';

const published = {
  course: {
    laps: 1,
    lapLength: 2000,
    raceDistance: 2000,
    feeds: [{ id: 'feed#0', start: 0, handUp: 150, end: 300 }],
    koms: [{ id: 'summit#0', at: 1100 }],
    kites: [{ id: 'kite#0', at: 1585 }],
    finish: { id: 'finish#0', at: 1985 },
  },
};

describe('the course a check reads off the page', () => {
  it('is what the probe publishes, once it is whole', () => {
    const course = courseFromProbe(published);
    expect(firstKomAt(course)).toBe(1100);
    expect(climbSampleFrom(course)).toBe(500);
  });

  it('fails when the probe publishes no course at all', () => {
    expect(() => courseFromProbe(null)).toThrow(/course/);
    expect(() => courseFromProbe({})).toThrow(/course/);
  });

  it('fails on a missing or non-finite number rather than checking against it', () => {
    const broken = (edit: (c: typeof published.course) => unknown) => {
      const course = structuredClone(published.course);
      edit(course);
      return () => courseFromProbe({ course });
    };
    expect(broken((c) => (c.koms[0]!.at = NaN))).toThrow(/koms/);
    expect(broken((c) => (c.koms[0]!.at = Infinity))).toThrow(/koms/);
    expect(broken((c) => delete (c.koms[0] as { at?: number }).at)).toThrow(/koms/);
    expect(broken((c) => (c.koms = []))).toThrow(/koms/);
    expect(broken((c) => (c.finish.at = NaN))).toThrow(/finish/);
    expect(broken((c) => (c.feeds[0]!.handUp = NaN))).toThrow(/feeds/);
    expect(broken((c) => (c.feeds = []))).toThrow(/feeds/);
    expect(broken((c) => (c.raceDistance = NaN))).toThrow(/raceDistance/);
    expect(broken((c) => (c.laps = 0))).toThrow(/laps/);
  });
});

describe('which distance the HUD should be showing', () => {
  const course = courseFromProbe(published);
  it('says KOM until the summit, FINISH after, and nothing close enough to the flip to judge', () => {
    expect(expectedDistanceLabel(course, 500)).toBe('KOM');
    expect(expectedDistanceLabel(course, 1090)).toBeNull();
    expect(expectedDistanceLabel(course, 1110)).toBeNull();
    expect(expectedDistanceLabel(course, 1200)).toBe('FINISH');
  });

  it('follows the next KOM over laps', () => {
    const two = courseFromProbe({
      course: {
        ...published.course,
        laps: 2,
        raceDistance: 4000,
        koms: [
          { id: 'summit#0', at: 1100 },
          { id: 'summit#1', at: 3100 },
        ],
        finish: { id: 'finish#1', at: 3985 },
      },
    });
    expect(expectedDistanceLabel(two, 1200)).toBe('KOM');
    expect(expectedDistanceLabel(two, 3200)).toBe('FINISH');
  });
});
