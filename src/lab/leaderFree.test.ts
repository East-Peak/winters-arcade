import { expect, it } from 'vitest';
import { STUDY_WINDS } from './leaderRuleStudy';
import { GAME } from '../game/config';
import { playRace } from './play';
import { runStudyRace } from './leaderRuleStudy';

it('runs the actual three study arms without leaking rules into a subsequent default race', () => {
  const job = { course: 'slice', wind: 'northerly', persona: 'attacker', seed: 1 } as const;
  const saved = JSON.stringify(GAME);
  const baseline = playRace({
    course: job.course,
    persona: job.persona,
    seed: job.seed,
    wind: STUDY_WINDS.find((w) => w.name === job.wind)!.wind,
  });
  const shipped = runStudyRace({ ...job, mode: 2 });
  const off = runStudyRace({ ...job, mode: 1 });
  const chase = runStudyRace({ ...job, mode: 'free-chase' });
  expect(JSON.stringify(shipped.record)).toBe(JSON.stringify(baseline));
  expect(shipped.observation.chaseSeconds).toBe(0);
  expect(off.observation.chaseSeconds).toBe(0);
  let ticks = 0;
  playRace({
    course: job.course,
    persona: job.persona,
    seed: job.seed,
    leaderFree: true,
    onStep: (_before, after) => {
      ticks = Math.max(ticks, after.allocation.tick);
      expect(after.riders[1]!.profile.tactics).toBeDefined();
      expect(after.riders[0]!.profile.ally).toBe('rose');
    },
  });
  expect(ticks).toBeGreaterThan(0);
  expect(chase.observation.chaseSeconds).toBeGreaterThan(0);
  expect(chase.observation.clearLeaderPickups).toBeGreaterThan(0);
  expect(
    JSON.stringify(
      playRace({
        course: job.course,
        persona: job.persona,
        seed: job.seed,
        wind: STUDY_WINDS.find((w) => w.name === job.wind)!.wind,
      }),
    ),
  ).toBe(JSON.stringify(baseline));
  expect(JSON.stringify(GAME)).toBe(saved);
}, 30_000);
