import { describe, expect, it } from 'vitest';
import { COURSE_IDS, courseDefinition } from '.';
import { freezeCourse } from '../course';
import { DOLCE_VITA } from './presenters';

describe('the club that presents a course', () => {
  it('puts Winters Road Race on for both of its courses, the full lap and Cantelow', () => {
    for (const id of COURSE_IDS) {
      const presenter = courseDefinition(id).presenter;
      expect(presenter, id).toEqual(DOLCE_VITA);
      expect(presenter?.event).toBe('Winters Road Race');
      expect(presenter?.name).toBe('Dolce Vita Cycling');
    }
  });

  it('carries the ten partners of the club slide, each once', () => {
    const partners = DOLCE_VITA.partners ?? [];
    expect(partners).toHaveLength(10);
    expect(new Set(partners).size).toBe(10);
    expect([...partners].sort()).toEqual(
      [
        'achieve-training-coaching',
        'cassette-fit-studio',
        'clubhouse-velo',
        'hummingbird-fuels',
        'letrigo',
        'one-wealth-advisors',
        'pink-puffin-bicycles',
        'redwood-cycle-house',
        'reserve',
        'stromm-cycles',
      ].sort(),
    );
  });

  it('has the club colors as hex, deep green first of them', () => {
    expect(DOLCE_VITA.palette).toEqual({
      deep: '#00210f',
      forest: '#034424',
      green: '#036a3b',
      cream: '#f5f0e6',
      pink: '#ff96d3',
      lemon: '#fbdf12',
    });
  });

  it('stays the same through more laps and through freezing', () => {
    expect(courseDefinition('winters', 3).presenter).toEqual(DOLCE_VITA);
    expect(Object.isFrozen(courseDefinition('winters', 3).presenter)).toBe(true);
    const frozen = freezeCourse({ ...courseDefinition('slice') });
    expect(Object.isFrozen(frozen.presenter?.palette)).toBe(true);
    expect(Object.isFrozen(frozen.presenter?.partners)).toBe(true);
  });
});
