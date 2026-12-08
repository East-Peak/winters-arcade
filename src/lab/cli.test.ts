import { describe, expect, it } from 'vitest';
import { defaultOptions, execute, inlineRunner, parseArgs } from './cli';
import { planJobs } from './plan';

describe('the course option', () => {
  it('defaults to the default course, reads --course, and refuses an unknown one', () => {
    expect(defaultOptions().course).toBe('slice');
    expect(parseArgs(['--course', 'slice']).course).toBe('slice');
    expect(() => parseArgs(['--course', 'nowhere'])).toThrow(/unknown course/);
  });

  it('has no targets to check on any other course', () => {
    expect(() => parseArgs(['--course', 'slice', '--check'])).not.toThrow();
  });

  it('plans every job on the chosen course', () => {
    const jobs = planJobs({ ...defaultOptions(), races: 3, only: 'personas' });
    expect(jobs.length).toBeGreaterThan(0);
    expect(jobs.every((j) => j.course === 'slice')).toBe(true);
  });
});

describe('parseArgs', () => {
  it('has the defaults of the brief: 500 races', () => {
    const o = defaultOptions();
    expect(o.races).toBe(500);
    expect(o.only).toBe('all');
    expect(o.check).toBe(false);
  });

  it('reads every flag', () => {
    const o = parseArgs([
      '--races',
      '40',
      '--seed',
      '7',
      '--persona',
      'casual,expert',
      '--only',
      'targets',
      '--set',
      'GAME.chase.bonus=0.6',
      '--set',
      'TUNING.draft.maxReduction=0.35',
      '--json',
      'out.json',
      '--check',
      '--workers',
      '3',
    ]);
    expect(o).toMatchObject({
      races: 40,
      seed: 7,
      personas: ['casual', 'expert'],
      only: 'targets',
      set: ['GAME.chase.bonus=0.6', 'TUNING.draft.maxReduction=0.35'],
      json: 'out.json',
      check: true,
      workers: 3,
    });
  });

  it('--scenario names the scenarios to run, and refuses one that does not exist', () => {
    expect(parseArgs(['--scenario', 'drop-4-summit,ablate-cups']).scenarios).toEqual([
      'drop-4-summit',
      'ablate-cups',
    ]);
    expect(defaultOptions().scenarios).toBeNull();
    expect(() => parseArgs(['--scenario', 'nope'])).toThrow(/unknown scenario/i);
  });

  it('--field sets the riders in the race, the shipped twelve without it', () => {
    expect(defaultOptions().field).toBeNull();
    expect(parseArgs(['--field', '6']).field).toBe(6);
    expect(() => parseArgs(['--field', '1'])).toThrow(/positive integer/i);
  });

  it('fails loudly on anything it does not know', () => {
    expect(() => parseArgs(['--bogus'])).toThrow(/unknown option/i);
    expect(() => parseArgs(['--races'])).toThrow(/needs a value/i);
    expect(() => parseArgs(['--races', 'x'])).toThrow(/positive integer/i);
    expect(() => parseArgs(['--persona', 'nobody'])).toThrow(/unknown persona/i);
    expect(() => parseArgs(['--only', 'nothing'])).toThrow(/--only/);
  });
});

describe('execute --check', () => {
  it('fails, and names them, when enforced targets never ran', async () => {
    const options = { ...defaultOptions(), races: 1, only: 'personas' as const, check: true };
    const run = await execute(options, inlineRunner(options));
    expect(run.exitCode).toBe(1);
    expect(run.text).toContain('not measured');
    expect(run.text).toContain('mistake.bust.cost');
  });

  it('prints, and puts in the JSON, enforced ids that have no usable result', async () => {
    const options = { ...defaultOptions(), races: 1, only: 'personas' as const, check: true };
    const run = await execute(options, inlineRunner(options));
    expect(run.json).toHaveProperty('enforcedInvalid', []);
  });

  it('without --check the same run exits 0', async () => {
    const options = { ...defaultOptions(), races: 1, only: 'personas' as const };
    expect((await execute(options, inlineRunner(options))).exitCode).toBe(0);
  });
});
