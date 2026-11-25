import { describe, expect, it } from 'vitest';
import profile from './course-profile.json';

describe('course-profile.json', () => {
  it('has 402 points at 100 m steps', () => {
    expect(profile.points).toHaveLength(402);
    expect(profile.step_m).toBe(100);
  });
});
