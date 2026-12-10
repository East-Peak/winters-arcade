import { playRace } from './play';
import { describe, expect, it } from 'vitest';
import { cooperationScenario } from './cooperation';

describe('physical cooperation scenarios', () => {
  it('an organized chase of four-plus catches a solo most of the time', () => {
    const runs = Array.from({ length: 8 }, (_, seed) =>
      cooperationScenario('slice', seed, 1, 'organized', true),
    );
    expect(runs.filter((r) => r.catchTime !== null).length).toBeGreaterThanOrEqual(6);
    expect(runs.some((r) => r.maxWorkers >= 4)).toBe(true);
  });
  it('a cooperating three survives substantially more than a refusing three', () => {
    const runs = Array.from({ length: 8 }, (_, seed) =>
      ['committed', 'refusing'].map((arm) =>
        cooperationScenario('slice', seed, 3, arm as 'committed' | 'refusing', true),
      ),
    );
    const wins = (arm: number) => runs.filter((r) => r[arm]!.survived).length;
    expect(wins(0) - wins(1)).toBeGreaterThanOrEqual(3);
  });
  it.each(['slice', 'winters'] as const)(
    'a bunch with nobody willing on %s lets the solo go',
    (course) => {
      const runs = Array.from({ length: 8 }, (_, seed) =>
        cooperationScenario(course, seed, 1, 'bunch-refuses', true),
      );
      expect(runs.filter((r) => r.survived).length).toBeGreaterThanOrEqual(6);
    },
  );
});

it('carries the option and seed through real lab races without altering defaults', () => {
  const options = { course: 'slice', seed: 43, persona: 'attacker' } as const;
  const baseline = JSON.stringify(playRace(options));
  let key: number | undefined;
  playRace({
    ...options,
    cooperation: true,
    onStep: (_, next) => {
      key = next.cooperation?.key;
    },
  });
  expect(key).toBe((43 ^ 0x636f6f70) >>> 0);
  expect(JSON.stringify(playRace(options))).toBe(baseline);
}, 15000);

it('summarizes catches only among caught runs and pull shares over actual seconds', async () => {
  const { summarizeCooperation } = await import('./cooperation');
  const row = {
    survived: true,
    resolved: true,
    catchTime: null as number | null,
    liveTime: 10,
    stalledTime: 2,
    pulls: [1, 3],
  };
  const summary = summarizeCooperation([row, { ...row, survived: false, catchTime: 6 }]);
  expect(summary).toEqual({
    races: 2,
    resolved: 2,
    survival: 0.5,
    catchRate: 0.5,
    catchTime: 6,
    stallShare: 0.2,
    pullShares: [0.25, 0.75],
  });
});

it('opens the arranged move at its initial snapshot rather than a later unrelated attack', async () => {
  const { createLeaderObserver } = await import('./leaderRuleStudy');
  const { createRace } = await import('../game/race');
  const { loadTrack } = await import('../track');
  const base = createRace(loadTrack('slice'));
  const race = {
    ...base,
    riders: base.riders.map((r, i) => ({ ...r, s: i < 3 ? 600 - i * 3 : 500 - i * 3, v: 22 })),
  };
  expect(createLeaderObserver(race).result().moves[0]).toMatchObject({
    initialSize: 3,
    formedAt: 0,
  });
});

it.each(['slice', 'winters'] as const)(
  'a stock cooperating three on %s can both stay away and be caught',
  (course) => {
    const runs = Array.from({ length: 8 }, (_, i) =>
      cooperationScenario(course, i + 1, 3, 'committed'),
    );
    const wins = runs.filter((r) => r.survived).length;
    expect(wins).toBeGreaterThan(0);
    expect(wins).toBeLessThan(8);
  },
);

it('allows a sustained chase hesitation during live short-course moves', () => {
  let stalled = 0;
  let run = 0;
  for (let seed = 1; seed <= 8; seed++) {
    run = 0;
    playRace({
      course: 'slice',
      seed,
      persona: 'attacker',
      cooperation: true,
      onStep: (before, after) => {
        const move = after.move.move;
        if (!move || after.riders.some((r) => r.finishTime !== null)) {
          run = 0;
          return;
        }
        const field = after
          .cooperation!.groups.filter((g) =>
            g.riders.every((i) => !move.riders.includes(after.riders[i]!.profile.id)),
          )
          .sort((a, b) => b.riders.length - a.riders.length)[0];
        run = field?.queue.length === 0 ? run + after.time - before.time : 0;
        if (run >= 6) stalled += after.time - before.time;
      },
    });
  }
  expect(stalled).toBeGreaterThan(0);
}, 20000);
