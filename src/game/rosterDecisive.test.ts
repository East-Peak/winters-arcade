import { describe, expect, it } from 'vitest';
import { courseDefinition, validateCourse } from '../track';
import { markAt, rosterFor, ROSTER } from './roster';

const winters = courseDefinition('winters');
const lap = 6000;

describe('where the riders scripts place their decisive attacks', () => {
  it('is the earliest KOM of the last lap on a course that names nothing else', () => {
    expect(markAt(winters, 'kom')).toBe(3400);
    expect(markAt(courseDefinition('winters', 2), 'kom')).toBe(lap + 3400);
  });

  it('is the place the course names, on the last lap', () => {
    const named = { ...winters, decisive: { piece: 'finish' } };
    expect(markAt(named, 'kom')).toBe(5540);
    expect(markAt({ ...named, laps: 3 }, 'kom')).toBe(2 * lap + 5540);
  });

  it('is refused by validateCourse when the course names a piece or mark it does not have', () => {
    expect(() => validateCourse({ ...winters, decisive: { piece: 'nowhere' } })).toThrow(
      /decisive.*"nowhere"/,
    );
    expect(() =>
      validateCourse({ ...winters, decisive: { piece: 'finish', mark: 'start' } }),
    ).toThrow(/decisive/);
    expect(() => validateCourse({ ...winters, decisive: { piece: 'finish' } })).not.toThrow();
  });

  it('puts the climb attacks of the roster against that place', () => {
    const named = { ...winters, decisive: { piece: 'finish' } };
    const feather = rosterFor(named, ROSTER).find((r) => r.id === 'feather')!;
    // Two attacks 460 and 90 m before the place, then the sprint 130 m before the line.
    expect(feather.attacksAt).toEqual([5540 - 460, 5540 - 90, 5540 - 130]);
  });
});
