import { describe, expect, it } from 'vitest';
import { aiControl } from '../game/ai';
import type { Fixture } from './fixtures';
import { CHECKPOINT_EVERY, CHECKPOINT_FIELDS, createRecorder, recordFixture } from './record';
import { runFixture, type StepInfo } from './run';

const SMALL: Fixture = {
  id: 'unit-sit-in',
  about: 'a short, quiet race for the recorder tests',
  roster: 'default',
  player: { persona: 'sit-in', seed: 1 },
};

const steps = (fixture: Fixture): StepInfo[] => {
  const all: StepInfo[] = [];
  runFixture(fixture, { onStep: (info) => all.push(info) });
  return all;
};

describe('runFixture', () => {
  const all = steps(SMALL);

  it('numbers the steps from 1 and chains them', () => {
    expect(all[0]?.step).toBe(1);
    all.forEach((info, i) => {
      expect(info.step).toBe(i + 1);
      if (i > 0) expect(info.before).toBe((all[i - 1] as StepInfo).after);
    });
  });

  it('hands over the control every rider was given, the AI as aiControl gives it', () => {
    const { before, controls, after } = all[200] as StepInfo;
    const { track } = runFixture(SMALL, { onStep: () => undefined });
    expect(controls).toHaveLength(before.riders.length);
    for (let i = 1; i < controls.length; i++) {
      expect(controls[i]).toEqual(aiControl(i, before, track));
    }
    expect(after.time).toBeGreaterThan(before.time);
  });
});

describe('the recorder', () => {
  const golden = recordFixture(SMALL);

  it('records the same thing twice', () => {
    expect(JSON.parse(JSON.stringify(recordFixture(SMALL)))).toEqual(
      JSON.parse(JSON.stringify(golden)),
    );
  });

  it('takes a checkpoint every CHECKPOINT_EVERY steps, for every rider, with the fields named', () => {
    const { checkpoints, ids } = golden;
    expect(checkpoints.length).toBe(Math.floor(golden.steps / CHECKPOINT_EVERY));
    checkpoints.forEach((c, i) => {
      expect(c.step).toBe((i + 1) * CHECKPOINT_EVERY);
      expect(c.riders).toHaveLength(ids.length);
      for (const rider of c.riders) expect(rider).toHaveLength(CHECKPOINT_FIELDS.length);
    });
    expect(golden.checkpointFields).toEqual(CHECKPOINT_FIELDS);
  });

  it('has no intent yet: the slot is there for the rider brains', () => {
    expect(golden.checkpoints.every((c) => !('intents' in c))).toBe(true);
  });

  it('digests every step, not only the checkpoints', () => {
    const all = steps(SMALL);
    const feed = (tamper: boolean): string => {
      const recorder = createRecorder(SMALL);
      all.forEach((info, i) => {
        // Step 7 is nowhere near a checkpoint, and `lean` is not a checkpoint field.
        if (tamper && i === 6) {
          const riders = info.after.riders.map((r, k) =>
            k === 1 ? { ...r, lean: r.lean + 1e-12 } : r,
          );
          recorder.onStep({ ...info, after: { ...info.after, riders } });
        } else recorder.onStep(info);
      });
      const first = recorder.checkpoints[0];
      return JSON.stringify({ riders: first?.riders, digest: first?.digest });
    };
    const plain = JSON.parse(feed(false)) as { riders: unknown; digest: string };
    const tampered = JSON.parse(feed(true)) as { riders: unknown; digest: string };
    expect(tampered.riders).toEqual(plain.riders);
    expect(tampered.digest).not.toBe(plain.digest);
  });

  it('lists events in emission order with the step they came in', () => {
    expect(golden.events.length).toBeGreaterThan(0);
    const stepsSeen = golden.events.map((e) => e.step);
    expect([...stepsSeen].sort((a, b) => a - b)).toEqual(stepsSeen);
    expect(golden.events.filter((e) => e.type === 'finish').length).toBeGreaterThan(0);
  });

  it('keeps the terminal snapshot and the settled results', () => {
    expect(golden.terminal.phase).toBe('finished');
    expect(golden.terminal.riders).toHaveLength(golden.ids.length);
    expect(golden.results.map((r) => r.id).sort()).toEqual([...golden.ids].sort());
    expect(golden.projected).toEqual([]);
    expect(golden.timedOut).toBe(false);
  });
});
