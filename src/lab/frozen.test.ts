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
 * and chunk size it plans, and to a single byte of src/lab/targets.ts, metrics.ts or analysis.ts.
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

  const BASELINE =
    '~/.openclaw/workspace/projects/winters-road-race/game/goal-a/baselines/balance-metrics-2026-12-10.json';
  // Successor baseline (owner approved 2026-12-10): the output of the live main line f1cef5d,
  // byte-identical on playtest. The original balance-metrics.json is kept beside it; it went
  // stale at 1db77aa (approved braking change, 2026-11-26).
  // targets.ts holds the thresholds. metrics.ts and analysis.ts compute what they read, so a
  // change to either can move a metric without touching a threshold. A track may have to edit
  // them (metrics.ts reads the course's landmarks by name), so the rule for them is not "never":
  // the edit must leave `balance -- --check --json` identical to the saved baseline, and only
  // then is the digest in frozen.json re-pinned, in the same commit.
  const sources = [
    { file: 'targets.ts', why: `${MOVED}: its thresholds must not change` },
    {
      file: 'metrics.ts',
      why: `it computes what the thresholds read: a change is allowed only if \`npm run balance -- --check --json out.json\` still matches ${BASELINE} exactly; then re-pin this digest`,
    },
    {
      file: 'analysis.ts',
      why: `it computes what the thresholds read: a change is allowed only if \`npm run balance -- --check --json out.json\` still matches ${BASELINE} exactly; then re-pin this digest`,
    },
  ] as const;

  it.each(sources)('keeps src/lab/$file byte for byte', ({ file, why }) => {
    const source = readFileSync(join(__dirname, file), 'utf8');
    expect(sha256(source), `src/lab/${file} changed: ${why}`).toBe(frozen.sourceSha256[file]);
  });
});
