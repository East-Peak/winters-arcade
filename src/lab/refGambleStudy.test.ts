import { expect, it } from 'vitest';
import { createExcursionCounter, studyJobs, summarizeGamble, mergeGamble } from './refGambleStudy';
it('counts one caught excursion despite multiple busts; excludes lesson and held time', () => {
  const c = createExcursionCounter();
  for (let i = 0; i < 60; i++) c.step(true, true, false, false);
  expect(c.finish()).toEqual({ eligible: 1, caught: 0 });
  c.step(true, true, true, false);
  c.step(true, false, true, true);
  expect(c.finish()).toEqual({ eligible: 1, caught: 1 });
});
it('a lesson crossing restarts eligibility; brief dithers must accumulate the rule timer', () => {
  const c = createExcursionCounter();
  for (let i = 0; i < 90; i++) c.step(true, false, false, false);
  for (let i = 0; i < 20; i++) c.step(true, true, false, false);
  expect(c.finish().eligible).toBe(0);
  for (let i = 0; i < 20; i++) c.step(false, true, false, false);
  expect(c.finish().eligible).toBe(0);
});
it('partitions seeds with all paired arms together, and rejects missing/duplicate shards', () => {
  const all = studyJobs(4, 1, 1, 'slice');
  const a = studyJobs(4, 1, 2, 'slice');
  const b = studyJobs(4, 2, 2, 'slice');
  expect(all).toHaveLength(48);
  expect([...a, ...b].map((j) => JSON.stringify(j)).sort()).toEqual(
    [...all].map((j) => JSON.stringify(j)).sort(),
  );
  expect(() => mergeGamble([])).toThrow();
  expect(() =>
    mergeGamble([{ seeds: 4, shard: 1, shards: 2, course: 'slice', rows: [] }]),
  ).toThrow();
});
it('reports undefined rates without excursions and paired time gain only for valid finishers', () => {
  const rows = summarizeGamble([
    {
      seed: 1,
      mode: 'gamble',
      persona: 'legal',
      eligible: 0,
      caught: 0,
      busts: 0,
      dq: false,
      win: false,
      time: 100,
    },
    {
      seed: 1,
      mode: 'gamble',
      persona: 'careless',
      eligible: 2,
      caught: 1,
      busts: 2,
      dq: false,
      win: true,
      time: 95,
    },
    {
      seed: 2,
      mode: 'gamble',
      persona: 'careless',
      eligible: 1,
      caught: 1,
      busts: 3,
      dq: true,
      win: false,
      time: null,
    },
  ]);
  expect(rows[0]!.catchRate).toBeNull();
  expect(rows[1]).toMatchObject({ catchRate: 2 / 3, gain: 5, pairs: 1, cap: 'MISS', dqRate: 0.5 });
});
it('legal time during a hold ends the excursion before a later pass', () => {
  const c = createExcursionCounter();
  for (let i = 0; i < 31; i++) c.step(true, true, i === 30, false);
  for (let i = 0; i < 90; i++) c.step(false, true, false, true);
  for (let i = 0; i < 31; i++) c.step(true, true, i === 30, false);
  expect(c.finish()).toEqual({ eligible: 2, caught: 2 });
});
it('merges complete paired shards and rejects a duplicated row', () => {
  const files = [1, 2].map((shard) => ({
    seeds: 2,
    shard,
    shards: 2,
    course: 'slice' as const,
    rows: studyJobs(2, shard, 2, 'slice').map((j) => ({
      ...j,
      eligible: 0,
      caught: 0,
      busts: 0,
      dq: false,
      win: false,
      time: 100,
    })),
  }));
  expect(mergeGamble(files)).toHaveLength(24);
  expect(() => mergeGamble([files[0]!, files[0]!])).toThrow();
  files[1]!.rows[1] = files[1]!.rows[0]!;
  expect(() => mergeGamble(files)).toThrow();
});
it('reports opportunity-conditioned benefits and camper comparisons without hiding excluded pairs', () => {
  const base = {
    seed: 1,
    mode: 'gamble' as const,
    eligible: 1,
    caught: 0,
    busts: 0,
    dq: false,
    win: false,
  };
  const metrics = {
    opportunities: 1,
    blockedSeconds: 2,
    escapes: [{ at: 1, escapedAt: 4, speed: 20 }],
    samples: [
      { t: 1, s: 100, v: 10, place: 8 },
      { t: 14, s: 250, v: 10, place: 3 },
    ],
  };
  const rows = summarizeGamble([
    { ...base, persona: 'boxed', time: 98, escape: metrics },
    { ...base, persona: 'camper', time: 99, escape: metrics },
    {
      ...base,
      persona: 'legal-attacker',
      time: 100,
      escape: {
        ...metrics,
        escapes: [],
        samples: [
          { t: 1, s: 90, v: 10, place: 9 },
          { t: 14, s: 220, v: 10, place: 6 },
        ],
      },
    },
    { ...base, seed: 2, persona: 'boxed', time: null, dq: true, escape: metrics },
  ]);
  expect(rows[0]).toMatchObject({
    opportunitiesPerRace: 1,
    nonReturns: 0,
    blockedSeconds: 2,
    escapeSeconds: 2,
    escapePlaces: 2,
    escapePairs: 1,
    excludedEscapes: 1,
    opportunityGain: 2,
    opportunityPairs: 1,
    excludedOpportunityPairs: 1,
    camperMinusEscaper: 1,
    camperGate: 'PASS',
  });
});
