import { describe, expect, it } from 'vitest';
import { courseFromEnv } from './course';

describe('the golden races and Berkeley Hills', () => {
  it('has none yet: naming it is refused, never recorded against another course’s fixtures', () => {
    expect(() => courseFromEnv({ GOLDEN_COURSE: 'berkeley' })).toThrow(/no goldens/);
  });
  it('still names the courses that have them', () => {
    expect(courseFromEnv({ GOLDEN_COURSE: 'winters' })).toBe('winters');
  });
});
