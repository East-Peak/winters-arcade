import { describe, expect, it } from 'vitest';
import { fieldControls, stepRace } from '../game/race';
import { scene } from '../game/testScene';
import type { Race } from '../game/types';
import { courseDefinition } from '../track/courses';
import { courseTrack } from '../lab/play';
import type { Fixture } from './fixtures';
import type { Allocation } from '../game/allocation';
import { createRecorder, featuresOf, type Checkpoint, type Golden } from './record';
import type { StepInfo } from './run';

/**
 * The tactical state the golden recorder holds on the full lap only (B4): each rider's intent
 * and what it remembers, whether a press was opportunistic, every step; the move, every tick.
 * The slice's recording is untouched.
 */
const fixtureOn = (course: 'slice' | 'winters'): Fixture => ({
  id: `unit-${course}`,
  course,
  about: 'a hand-made race for the recorder tests',
  roster: 'default',
  player: { persona: 'sit-in', seed: 1 },
});

/**
 * One second (60 steps) of a hand-built race on `course` late in the lap, with a rider clear up
 * the road: the last step is the first checkpoint, and the first tick of the move.
 */
function stepsOn(course: 'slice' | 'winters'): StepInfo[] {
  const track = courseTrack(course);
  const spots = [900, 1000, 905, 900, 895, 890].map((s, i) => ({
    s,
    d: 1.3 + (i % 3) * 0.5,
    v: 20,
  }));
  let race: Race = scene(spots, [], track);
  const out: StepInfo[] = [];
  for (let step = 1; step <= 60; step++) {
    const mine = { steer: 0, action: false } as const;
    const controls = fieldControls(race, mine, track);
    const after = stepRace(race, mine, track);
    out.push({ step, before: race, controls, after });
    race = after;
  }
  return out;
}

/** The recorder's running digest at the first checkpoint, the end of these 60 steps. */
function digestOf(fixture: Fixture, infos: readonly StepInfo[]): string {
  const recorder = createRecorder(fixture);
  for (const info of infos) recorder.onStep(info);
  return (recorder.checkpoints[0] as Checkpoint).digest;
}

/** The same steps with one rider's memory changed in the last step, and nothing else. */
function withMemory(infos: readonly StepInfo[], rider: number, memory: Record<string, number>) {
  const copy = [...infos];
  const last = copy[copy.length - 1] as StepInfo;
  copy[copy.length - 1] = {
    ...last,
    after: {
      ...last.after,
      riders: last.after.riders.map((r, i) =>
        i === rider ? { ...r, brain: { ...r.brain, memory } } : r,
      ),
    },
  };
  return copy;
}

describe('which courses record tactics', () => {
  it('the full lap does and the slice does not', () => {
    expect(featuresOf(courseDefinition('winters')).tactics).toBe(true);
    expect(featuresOf(courseDefinition('slice')).tactics).toBe(false);
  });
});

describe('the mutation test: change only a tactical timer or a target, and the comparison trips', () => {
  const winters = stepsOn('winters');
  const base = digestOf(fixtureOn('winters'), winters);

  it('the same steps give the same digest', () => {
    expect(digestOf(fixtureOn('winters'), winters)).toBe(base);
  });

  it('a rider’s intent timer changing, by a hair, changes the full lap’s digest', () => {
    const memory = { since: 12.5 };
    const a = digestOf(fixtureOn('winters'), withMemory(winters, 2, memory));
    const b = digestOf(fixtureOn('winters'), withMemory(winters, 2, { since: 12.5 + 1e-9 }));
    expect(a).not.toBe(b);
    expect(a).not.toBe(base);
  });

  it('a rider’s target changing changes it too', () => {
    const a = digestOf(fixtureOn('winters'), withMemory(winters, 3, { wheel: 2 }));
    const b = digestOf(fixtureOn('winters'), withMemory(winters, 3, { wheel: 4 }));
    expect(a).not.toBe(b);
  });

  it('a rider’s intent changing changes it', () => {
    const last = winters[winters.length - 1] as StepInfo;
    const changed = [...winters.slice(0, -1)];
    changed.push({
      ...last,
      after: {
        ...last.after,
        riders: last.after.riders.map((r, i) =>
          i === 1 ? { ...r, brain: { ...r.brain, intent: 'chase' } } : r,
        ),
      },
    });
    expect(digestOf(fixtureOn('winters'), changed)).not.toBe(base);
  });

  it('a press being opportunistic changes it', () => {
    const last = winters[winters.length - 1] as StepInfo;
    const controls = last.controls.map((c, i) => (i === 2 ? { ...c, opportunistic: true } : c));
    expect(
      digestOf(fixtureOn('winters'), [...winters.slice(0, -1), { ...last, controls }]),
    ).not.toBe(base);
  });

  it('the move changing, by its timer alone, changes it', () => {
    const last = winters[winters.length - 1] as StepInfo;
    const move = last.after.move.move;
    expect(move, 'the hand-built race should have a move by now').not.toBeNull();
    const nudged = { ...last.after.move, move: { ...move!, since: move!.since + 1 } };
    const changed = [...winters.slice(0, -1), { ...last, after: { ...last.after, move: nudged } }];
    expect(digestOf(fixtureOn('winters'), changed)).not.toBe(base);
  });

  it('the allocation changing, by a rest timer alone, changes it', () => {
    const last = winters[winters.length - 1] as StepInfo;
    const { allocation } = last.after;
    const rest = allocation.rest.map((r, i) => (i === 2 ? r + 1 : r));
    const changed = [
      ...winters.slice(0, -1),
      { ...last, after: { ...last.after, allocation: { ...allocation, rest } } },
    ];
    expect(digestOf(fixtureOn('winters'), changed)).not.toBe(base);
  });

  it('a rider’s job changing changes it', () => {
    const last = winters[winters.length - 1] as StepInfo;
    const { allocation } = last.after;
    const roles = allocation.roles.map((r, i) => (i === 3 ? ('chase' as const) : r));
    const changed = [
      ...winters.slice(0, -1),
      { ...last, after: { ...last.after, allocation: { ...allocation, roles } } },
    ];
    expect(digestOf(fixtureOn('winters'), changed)).not.toBe(base);
  });

  it('every field of the allocation moves the digest: tick, roles, since, rest, passed, sitUp, bunchS, members', () => {
    const last = winters[winters.length - 1] as StepInfo;
    const { allocation } = last.after;
    const nudge = (xs: readonly number[]): number[] => xs.map((x, i) => (i === 2 ? x + 1 : x));
    const mutations: Record<string, Allocation> = {
      tick: { ...allocation, tick: allocation.tick + 1 },
      roles: {
        ...allocation,
        roles: allocation.roles.map((r, i) => (i === 3 ? ('chase' as const) : r)),
      },
      since: { ...allocation, since: nudge(allocation.since) },
      rest: { ...allocation, rest: nudge(allocation.rest) },
      passed: { ...allocation, passed: nudge(allocation.passed) },
      sitUp: { ...allocation, sitUp: allocation.sitUp + 2 },
      bunchS: { ...allocation, bunchS: allocation.bunchS + 1e-6 },
      members: { ...allocation, members: allocation.members.map((m, i) => (i === 4 ? !m : m)) },
    };
    // every field of the allocation is covered by a mutation
    expect(Object.keys(mutations).sort()).toEqual(Object.keys(allocation).sort());
    for (const [field, mutated] of Object.entries(mutations)) {
      const changed = [
        ...winters.slice(0, -1),
        { ...last, after: { ...last.after, allocation: mutated } },
      ];
      expect(digestOf(fixtureOn('winters'), changed), field).not.toBe(base);
    }
  });

  it('none of it reaches the slice’s digest: a slice recording is byte for byte what it was', () => {
    const slice = stepsOn('slice');
    const plain = digestOf(fixtureOn('slice'), slice);
    expect(digestOf(fixtureOn('slice'), withMemory(slice, 2, { since: 1 }))).toBe(plain);
  });
});

describe('what a full-lap golden holds', () => {
  const winters: Golden = (() => {
    const recorder = createRecorder(fixtureOn('winters'));
    const infos = stepsOn('winters');
    for (const info of infos) recorder.onStep(info);
    const last = infos[infos.length - 1] as StepInfo;
    return recorder.finish(last.after, false, courseTrack('winters'));
  })();

  it('keeps the move at every checkpoint (every tick) and each rider’s brain at the end', () => {
    expect(winters.checkpoints).toHaveLength(1);
    expect(winters.checkpoints[0]?.move?.tick).toBe(1);
    expect(winters.checkpoints[0]?.move?.move?.riders).toEqual(['diesel']);
    expect(winters.terminal.tactics?.move.tick).toBe(1);
    expect(winters.checkpoints[0]?.allocation?.tick).toBe(1);
    expect(winters.checkpoints[0]?.allocation?.roles).toHaveLength(6);
    expect(winters.terminal.tactics?.allocation.tick).toBe(1);
    expect(winters.terminal.tactics?.brains).toHaveLength(6);
    expect(winters.terminal.tactics?.brains[1]?.intent).toBe('ride');
  });

  it('a slice recording carries none of those keys', () => {
    const recorder = createRecorder(fixtureOn('slice'));
    const infos = stepsOn('slice');
    for (const info of infos) recorder.onStep(info);
    const last = infos[infos.length - 1] as StepInfo;
    const slice = recorder.finish(last.after, false, courseTrack('slice'));
    expect(JSON.stringify(slice)).not.toContain('"move"');
    expect(JSON.stringify(slice)).not.toContain('"tactics"');
    expect(JSON.stringify(slice)).not.toContain('"allocation"');
    expect(Object.keys(slice.checkpoints[0] as object)).toEqual([
      'step',
      'time',
      'riders',
      'intents',
      'digest',
    ]);
    expect(Object.keys(slice.terminal)).not.toContain('tactics');
  });

  it('is repeatable: the same steps record the same thing', () => {
    const again = (() => {
      const recorder = createRecorder(fixtureOn('winters'));
      const infos = stepsOn('winters');
      for (const info of infos) recorder.onStep(info);
      const last = infos[infos.length - 1] as StepInfo;
      return recorder.finish(last.after, false, courseTrack('winters'));
    })();
    expect(JSON.parse(JSON.stringify(again))).toEqual(JSON.parse(JSON.stringify(winters)));
  });
});
