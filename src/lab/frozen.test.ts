import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseArgs } from './cli';
import { DEFAULT_CHUNK, planJobs, selection, TARGET_SCENARIOS } from './plan';
import { ENFORCED_TARGETS, TARGETS } from './targets';
import frozen from './frozen.json';

/*
 * Goal A is a behaviour-preserving refactor, so it cannot move the balance targets.
 * frozen.json is the picture of them taken at main a266417; this file holds Goal A to it.
 *
 * What is caught: any change to the enforced ids or their order, to a target's id, label or
 * threshold text, to the arguments `npm run balance -- --check` runs with, to the scenarios
 * and chunk size it plans, and to a single byte of src/lab/targets.ts.
 * What is not: a threshold lives inside each `measure` closure as code, so it is only caught
 * through the source digest, which also trips on harmless edits (a comment, a reformat).
 * A digest failure is a prompt to look, not proof of a moved target.
 *
 * There is no command to re-freeze. A goal that is allowed to move balance edits frozen.json
 * by hand and says why in the commit.
 */

const MOVED = 'Goal A cannot move balance targets';

const sha256 = (text: string): string => createHash('sha256').update(text).digest('hex');
const sha256Json = (value: unknown): string => sha256(JSON.stringify(value));

describe('the frozen balance targets', () => {
  it('enforces the same 25 ids, in the same order', () => {
    expect(frozen.enforced).toHaveLength(25);
    expect(ENFORCED_TARGETS, MOVED).toEqual(frozen.enforced);
  });

  it('keeps every target id, label and threshold text', () => {
    const now = TARGETS.map((t) => ({
      id: t.id,
      label: t.label,
      target: t.target,
      info: t.info === true,
    }));
    expect(now, MOVED).toEqual(frozen.targets);
  });

  it('runs --check with the default arguments, scenarios and chunk size', () => {
    const options = parseArgs(['--check']);
    expect(options, MOVED).toEqual(frozen.check.options);
    expect(selection(options), MOVED).toEqual(frozen.check.selection);
    expect(TARGET_SCENARIOS, MOVED).toEqual(frozen.check.targetScenarios);
    expect(DEFAULT_CHUNK, MOVED).toBe(frozen.check.chunk);
    expect(sha256Json(planJobs(options)), MOVED).toBe(frozen.check.jobsDigest);
  });

  it('keeps targets.ts byte for byte (where the thresholds live)', () => {
    const source = readFileSync(join(__dirname, 'targets.ts'), 'utf8');
    expect(sha256(source), `${MOVED}: src/lab/targets.ts changed`).toBe(frozen.targetsSourceSha256);
  });
});
