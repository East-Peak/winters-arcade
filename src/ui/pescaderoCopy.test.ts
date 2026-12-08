import { expect, it } from 'vitest';
import { courseDefinition } from '../track/courses';
import { boostText, realRace } from './copy';

it('explains Pescadero boosts and credits its event without an empty year separator', () => {
  expect(boostText('pescadero', false)).toContain('primes, KOM');
  expect(boostText('pescadero', false)).toContain('1.5x');
  expect(boostText('pescadero', true)).not.toContain('undefined');
  expect(realRace(courseDefinition('pescadero').labels.about).fine).toContain('(Pescadero, CA)');
});

it('preserves the Winters and Berkeley footer bytes', () => {
  expect(realRace(courseDefinition('winters').labels.about).fine).toBe(
    'An arcade interpretation of the Winters Road Race course — not course guidance.',
  );
  expect(realRace(courseDefinition('berkeley').labels.about).fine).toBe(
    'An arcade interpretation of the Berkeley Hills Road Race course, put on by the Berkeley Bicycle Club (Orinda, CA, since 1957) — not course guidance.',
  );
});

it('uses the promoter article supplied by Pescadero', () => {
  expect(realRace(courseDefinition('pescadero').labels.about).fine).toBe(
    'An arcade interpretation of the Pescadero Coastal Classic course, put on by Alto Velo (Pescadero, CA) — not course guidance.',
  );
});
