import { expect, it } from 'vitest';
import { playRace } from './play';

it('passes the opt-in rule to the lab without changing omitted-rule records', () => {
  let saw = false;
  playRace({
    seed: 1,
    persona: 'expert',
    course: 'slice',
    capSeconds: 0.1,
    effortMode: 'sit-in',
    onStep(_, after) {
      saw = after.effortMode === 'sit-in' && after.riders[0]!.effortFlow !== undefined;
    },
  });
  expect(saw).toBe(true);
  const options = {
    seed: 1,
    persona: 'expert' as const,
    course: 'slice' as const,
    capSeconds: 0.1,
  };
  expect(playRace({ ...options, effortMode: undefined })).toEqual(playRace(options));
});
