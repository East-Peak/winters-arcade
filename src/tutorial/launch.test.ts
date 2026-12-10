import { expect, it } from 'vitest';
import { tutorialLaunch, graduationTransition } from './launch';
it('reserves normal twelve-rider, three-lap raw world and coaching for graduation', () => {
  expect(tutorialLaunch('graduation')).toEqual({ field: 12, laps: 3, paced: false });
  expect(tutorialLaunch('line')).toEqual({ field: 6, laps: 1, paced: true });
  expect(tutorialLaunch(null)).toBeNull();
});
it('rebuilds the whole page exactly on entry into graduation', () => {
  expect(graduationTransition('sprint', 'graduation')).toBe('?tutorial=graduation');
  expect(graduationTransition('graduation', 'graduation')).toBeNull();
  expect(graduationTransition('line', 'wind')).toBeNull();
});
