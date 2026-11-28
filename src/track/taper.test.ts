import { describe, expect, it } from 'vitest';
import { freezeCourse, helpTaper, validateCourse } from './course';
import { courseDefinition } from './courses';
import { loopCourse } from '../test/loopCourse';

describe('the catch-up taper, a property of the course', () => {
  const winters = courseDefinition('winters');

  it('winters: full to the feed zone end, a straight line down to the KOM, nothing after', () => {
    const feedEnd = 2600;
    const kom = 3400;
    expect(helpTaper(winters, 0)).toBe(1);
    expect(helpTaper(winters, feedEnd)).toBe(1);
    expect(helpTaper(winters, (feedEnd + kom) / 2)).toBeCloseTo(0.5, 12);
    expect(helpTaper(winters, feedEnd + 0.25 * (kom - feedEnd))).toBeCloseTo(0.75, 12);
    expect(helpTaper(winters, kom)).toBe(0);
    expect(helpTaper(winters, 5000)).toBe(0);
  });

  it('slice: full everywhere, exactly 1', () => {
    const slice = courseDefinition('slice');
    for (const s of [0, 300, 1100, 1999]) expect(helpTaper(slice, s)).toBe(1);
  });

  it('names its two landmarks; the numbers are the pieces', () => {
    expect(winters.taper).toEqual({
      fullUntil: { piece: 'feed', mark: 'end' },
      zeroAt: { piece: 'summit' },
    });
  });

  it('on a course of several laps the taper is the final lap only: earlier laps get full help', () => {
    const two = freezeCourse({
      ...loopCourse(2),
      taper: { fullUntil: { piece: 'feed-a', mark: 'end' }, zeroAt: { piece: 'kom-a' } },
    });
    // Lap length 400; feed-a ends at 70, kom-a at 120.
    expect(helpTaper(two, 120)).toBe(1);
    expect(helpTaper(two, 399)).toBe(1);
    expect(helpTaper(two, 400 + 70)).toBe(1);
    expect(helpTaper(two, 400 + 95)).toBeCloseTo(0.5, 12);
    expect(helpTaper(two, 400 + 120)).toBe(0);
    expect(helpTaper(two, 400 + 300)).toBe(0);
  });

  it('is refused when a landmark names no piece, has no mark to read, or the order is wrong', () => {
    const base = loopCourse(1);
    const taper = (fullUntil: object, zeroAt: object) =>
      freezeCourse({ ...base, taper: { fullUntil, zeroAt } as never });
    expect(() => validateCourse(taper({ piece: 'nope' }, { piece: 'kom-a' }))).toThrow(/nope/);
    expect(() => validateCourse(taper({ piece: 'kom-b' }, { piece: 'kom-a' }))).toThrow(/taper/);
    expect(() => validateCourse(taper({ piece: 'feed-a' }, { piece: 'kom-a' }))).toThrow(/mark/);
  });
});
