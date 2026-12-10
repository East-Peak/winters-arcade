import { describe, expect, it } from 'vitest';
import {
  parseSelection,
  selectProfiles,
  parseGateArgs,
  chooseChecks,
  runPool,
  mergeSummaries,
  screenCommand,
  SCREEN_PROFILES,
  mobileUnitNames,
} from '../scripts/lib/fastGate.mjs';

const names = [
  'phone',
  'phone landscape',
  'pixel',
  'small',
  'in-app',
  'layout',
  'mirror',
  'arrows',
  'laps',
  'desktop',
];
describe('browser shard selection', () => {
  it('keeps the default complete and ordered', () => {
    expect(selectProfiles(names, parseSelection([]))).toEqual(names);
  });
  it('matches profiles exactly, preserving legacy substring selection separately', () => {
    expect(selectProfiles(names, parseSelection(['--profile', 'phone']))).toEqual(['phone']);
    expect(selectProfiles(names, parseSelection(['--only', 'phone']))).toEqual([
      'phone',
      'phone landscape',
    ]);
  });
  it('partitions every unit exactly once for every supported shard count', () => {
    for (let count = 1; count <= names.length; count++) {
      const shards = Array.from({ length: count }, (_, i) =>
        selectProfiles(names, parseSelection(['--shard', `${i + 1}/${count}`])),
      );
      const union = shards.flat();
      expect([...union].sort()).toEqual([...names].sort());
      expect(new Set(union).size).toBe(names.length);
      expect(
        Math.max(...shards.map((s) => s.length)) - Math.min(...shards.map((s) => s.length)),
      ).toBeLessThanOrEqual(1);
    }
  });
  it.each([
    ['--shard', '0/6'],
    ['--shard', '7/6'],
    ['--shard', '1/0'],
    ['--shard', '1.5/6'],
    ['--shard', '1/6junk'],
    ['--profile'],
    ['--only'],
    ['--profile', 'phone', '--shard', '1/6'],
    ['--profile', 'phone', '--only', 'phone'],
    ['--shard', '1/2', '--shard', '2/2'],
    ['--typo'],
  ])('rejects invalid arguments %j', (...args) => {
    expect(() => parseSelection(args)).toThrow();
  });
  it('rejects unknown exact profiles and empty shards', () => {
    expect(() => selectProfiles(names, parseSelection(['--profile', 'missing']))).toThrow();
    expect(() => selectProfiles(names, parseSelection(['--shard', '1/11']))).toThrow();
  });
  it('lists without selecting and accepts existing mobile switches', () => {
    expect(parseSelection(['--list-profiles']).list).toBe(true);
    expect(
      parseSelection([
        '--no-playthrough',
        '--pause-only',
        '--bubble-only',
        '--touch-only',
        '--allow-fallback-fonts',
      ]).list,
    ).toBe(false);
  });
});
describe('fast gate plan and scheduling', () => {
  it('defaults to four workers and validates concurrency', () => {
    expect(parseGateArgs([])).toEqual({ concurrency: 4, since: undefined });
    expect(parseGateArgs(['--concurrency', '6', '--since', 'origin/main'])).toEqual({
      concurrency: 6,
      since: 'origin/main',
    });
    for (const args of [['--concurrency', '0'], ['--concurrency', '2.5'], ['--since'], ['--wat']])
      expect(() => parseGateArgs(args)).toThrow();
  });
  it('selects CSS checks without racing or scenery checks', () => {
    expect(chooseChecks(['src/ui/title.css'])).toEqual(['check', 'screen', 'mobile']);
  });
  it('skips browsers for docs and cached courses only', () => {
    expect(chooseChecks(['docs/a.md', 'courses-src/a/cache/x.json'])).toEqual(['check']);
    expect(chooseChecks([])).toEqual(['check']);
  });
  it('keeps display checks conservative without racing', () => {
    expect(chooseChecks(['src/render/props/tree.ts'])).toEqual([
      'check',
      'screen',
      'mobile',
      'popout',
      'budget',
      'load',
    ]);
    expect(chooseChecks(['src/ui/title.ts'])).not.toContain('race');
  });
  it('selects race and balance together for racing and unknown shared changes', () => {
    for (const paths of [
      ['src/sim/race.ts'],
      ['src/track/a.ts'],
      ['src/game/a.ts'],
      ['src/lab/a.ts'],
      ['src/tuning.ts'],
      ['package-lock.json'],
      ['scripts/check-mobile.mjs'],
    ]) {
      expect(chooseChecks(paths)).toContain('race');
      expect(chooseChecks(paths)).toContain('balance');
    }
  });
  it('bounds concurrency and completes other jobs after failure', async () => {
    let active = 0;
    let peak = 0;
    const results = await runPool([0, 1, 2, 3, 4], 2, async (job: number) => {
      active++;
      peak = Math.max(peak, active);
      await new Promise((resolve) => setTimeout(resolve, 5));
      active--;
      return job === 1 ? 1 : 0;
    });
    expect(peak).toBe(2);
    expect(results).toEqual([0, 1, 0, 0, 0]);
  });
  it('merges original summary lines, including multiple scripts in a job', () => {
    expect(
      mergeSummaries([
        'PASS foo\n12 pass, 0 fail, 2 warn. Screenshots in x/\n',
        '3 pass, 1 fail.\n2 pass, 0 fail, 0 warn.',
      ]),
    ).toEqual({ pass: 17, fail: 1, warn: 2 });
  });
});

it('preserves the three original screen commands exactly', () => {
  expect(SCREEN_PROFILES.map(screenCommand)).toEqual([
    ['scripts/check-body.mjs'],
    ['scripts/check-mobile.mjs', '--only', 'desktop'],
    ['scripts/check-mobile.mjs', '--only', 'iPhone 13', '--no-playthrough'],
  ]);
  expect(selectProfiles(SCREEN_PROFILES, parseSelection(['--shard', '2/3']))).toEqual(['desktop']);
});
it('merges body summaries and ignores assertion details', () => {
  expect(mergeSummaries(['48 passed, 0 failed\n', 'PASS detail: 9 pass, 2 fail\n'])).toEqual({
    pass: 48,
    fail: 0,
    warn: 0,
  });
});

it('drains the queue and reports exceptional failures as results', async () => {
  const visited: number[] = [];
  const results = await runPool([0, 1, 2, 3], 2, async (job: number) => {
    visited.push(job);
    if (job === 0) throw new Error('log unavailable');
    await new Promise((resolve) => setTimeout(resolve, 5));
    return 0;
  });
  expect(visited.sort()).toEqual([0, 1, 2, 3]);
  expect(results[0]).toBeInstanceOf(Error);
  expect(results.slice(1)).toEqual([0, 0, 0]);
});

it('partitions only runnable mobile units when legacy modifiers are used', () => {
  const phones = ['phone', 'phone landscape'];
  const layouts = ['layout'];
  expect(mobileUnitNames(phones, layouts, {})).toEqual([...phones, ...layouts, 'desktop']);
  expect(mobileUnitNames(phones, layouts, { playthrough: false })).toEqual(phones);
  expect(mobileUnitNames(phones, layouts, { pauseOnly: true })).toEqual([...phones, 'desktop']);
  expect(mobileUnitNames(phones, layouts, { bubbleOnly: true })).toEqual(phones);
  expect(mobileUnitNames(phones, layouts, { touchOnly: true })).toEqual(phones);
  const runnable = mobileUnitNames(phones, layouts, { bubbleOnly: true });
  expect(() => selectProfiles(runnable, parseSelection(['--profile', 'desktop']))).toThrow();
  expect(() => selectProfiles(runnable, parseSelection(['--shard', '1/3']))).toThrow();
});

it('preserves the shared course selector alongside mobile sharding', () => {
  expect(
    selectProfiles(names, parseSelection(['--course', 'slice', '--profile', 'phone'])),
  ).toEqual(['phone']);
  expect(() => parseSelection(['--course'])).toThrow();
});
