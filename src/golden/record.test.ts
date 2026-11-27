import { describe, expect, it } from 'vitest';
import { aiControl } from '../game/brain';
import type { Race } from '../game/types';
import type { Fixture } from './fixtures';
import { CHECKPOINT_EVERY, CHECKPOINT_FIELDS, createRecorder, recordFixture } from './record';
import { runFixture, type StepInfo } from './run';

const SMALL: Fixture = {
  id: 'unit-sit-in',
  course: 'slice',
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

  describe('digests every step, not only the checkpoints', () => {
    const all = steps(SMALL);
    // Step 7 is nowhere near a checkpoint, and none of these fields is a checkpoint field.
    const first = (tamper: (info: StepInfo) => StepInfo) => {
      const recorder = createRecorder(SMALL);
      all.forEach((info, i) => recorder.onStep(i === 6 ? tamper(info) : info));
      const [checkpoint] = recorder.checkpoints;
      return { riders: checkpoint?.riders, digest: checkpoint?.digest };
    };
    const plain = first((info) => info);

    const seen = (name: string, tamper: (info: StepInfo) => StepInfo) =>
      it(`sees ${name}`, () => {
        const changed = first(tamper);
        expect(changed.riders).toEqual(plain.riders);
        expect(changed.digest).not.toBe(plain.digest);
      });

    seen('a rider field', (info) => ({
      ...info,
      after: {
        ...info.after,
        riders: info.after.riders.map((r, k) => (k === 1 ? { ...r, lean: r.lean + 1e-12 } : r)),
      },
    }));
    seen("what the player's button does", (info) => ({
      ...info,
      after: { ...info.after, action: info.after.action === 'none' ? 'attack' : 'none' },
    }));
    seen('the moto', (info) => ({
      ...info,
      after: { ...info.after, moto: { ...info.after.moto, glareLeft: 1 } },
    }));
    seen('a pick-up', (info) => ({
      ...info,
      after: {
        ...info.after,
        pickups: info.after.pickups.map((p, k) => (k === 0 ? { ...p, readyAt: 9 } : p)),
      },
    }));
  });

  it('records the moto, the pick-ups and the results with fixed fields, not whole objects', () => {
    expect(Object.keys(golden.terminal.moto)).toEqual([
      'offset',
      's',
      'd',
      'suspicion',
      'watching',
      'glareLeft',
    ]);
    expect(Object.keys(golden.terminal.pickups[0] as object)).toEqual([
      's',
      'd',
      'taken',
      'readyAt',
    ]);
    expect(Object.keys(golden.results[0] as object)).toEqual([
      'id',
      'name',
      'isPlayer',
      'place',
      'totalTime',
      'penaltySeconds',
      'status',
    ]);
    expect(golden.terminal.action).toBe(runFixture(SMALL).end.action);
  });

  it('digests the settled race too, so a change only the settling sees still shows', () => {
    const run = runFixture(SMALL);
    const recorder = (end: Race) => {
      const r = createRecorder(SMALL);
      return r.finish(end, false, run.track).settledDigest;
    };
    expect(golden.settledDigest).toMatch(/^[0-9a-f]{64}$/);
    expect(recorder(run.end)).toBe(golden.settledDigest);
    // `lean` is no checkpoint field, and settling never reads it: only the digest of the whole race sees it.
    const riders = run.end.riders.map((r, i) => (i === 2 ? { ...r, lean: r.lean + 1 } : r));
    expect(recorder({ ...run.end, riders })).not.toBe(golden.settledDigest);
    const slower = run.end.riders.map((r, i) => (i === 2 ? { ...r, v: r.v - 3 } : r));
    expect(recorder({ ...run.end, riders: slower })).not.toBe(golden.settledDigest);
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

describe('what the digest and the checkpoints hold of the brains', () => {
  const [first] = steps(SMALL);
  const info = first as StepInfo;
  const digestOf = (after: Race, controls = info.controls): string => {
    const recorder = createRecorder(SMALL);
    recorder.onStep({ ...info, controls, step: CHECKPOINT_EVERY, after });
    return recorder.checkpoints[0]?.digest ?? '';
  };

  it('names every rider’s intent at each checkpoint, in roster order', () => {
    const riders = info.after.riders.map((r, i) =>
      i === 2 ? { ...r, brain: { intent: 'elsewhere', memory: {} } } : r,
    );
    const recorder = createRecorder(SMALL);
    recorder.onStep({ ...info, step: CHECKPOINT_EVERY, after: { ...info.after, riders } });
    const names = recorder.checkpoints[0]?.intents;
    expect(names).toHaveLength(riders.length);
    expect(names?.[2]).toBe('elsewhere');
    expect(names?.filter((n) => n === 'ride')).toHaveLength(riders.length - 1);
  });

  it('digests the speed ceiling a control asked for, so a change of braking shows', () => {
    const braking = info.controls.map((c, i) => (i === 1 ? { ...c, cap: 9 } : c));
    expect(digestOf(info.after, braking)).not.toBe(digestOf(info.after));
  });

  it('digests which showing of a feed zone or KOM was taken, not only whether one was', () => {
    const took = (ids: string[]): Race => ({
      ...info.after,
      riders: info.after.riders.map((r, i) => (i === 1 ? { ...r, bottlesTaken: ids } : r)),
    });
    expect(digestOf(took(['feed#0']))).not.toBe(digestOf(took(['feed#1'])));
    expect(digestOf(took([]))).not.toBe(digestOf(took(['feed#0'])));
    const koms = (ids: string[]): Race => ({ ...info.after, komsTaken: ids });
    expect(digestOf(koms(['kom#0']))).not.toBe(digestOf(koms(['kom#1'])));
  });

  it('does not digest a rider’s memory (it is not state the rules read)', () => {
    const remembering = {
      ...info.after,
      riders: info.after.riders.map((r) => ({ ...r, brain: { ...r.brain, memory: { n: 3 } } })),
    };
    expect(digestOf(remembering)).toBe(digestOf(info.after));
  });
});
