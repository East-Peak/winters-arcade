import { expect, it } from 'vitest';
import { runGambleRace } from './refGambleStudy';

it('encounters physical boxed-in opportunities in an unmodified seeded Winters race', () => {
  const row = runGambleRace({ seed: 1, course: 'winters', mode: 'gamble', persona: 'boxed' });
  expect(row.escape!.opportunities).toBeGreaterThanOrEqual(1);
  expect(row.escape!.opportunities).toBeLessThanOrEqual(2);
  expect(row.escape!.blockedSeconds).toBeGreaterThan(0.3);
});
