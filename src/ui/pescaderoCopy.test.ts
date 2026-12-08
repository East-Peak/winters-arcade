import { expect, it } from 'vitest';
import { courseDefinition } from '../track/courses';
import { boostText, realRace } from './copy';

it('explains Pescadero boosts and credits its event without an empty year separator', () => {
  expect(boostText('pescadero', false)).toContain('primes, KOM');
  expect(boostText('pescadero', false)).toContain('1.5x');
  expect(boostText('pescadero', true)).not.toContain('undefined');
  expect(realRace(courseDefinition('pescadero').labels.about).fine).toContain('(Pescadero, CA)');
});
