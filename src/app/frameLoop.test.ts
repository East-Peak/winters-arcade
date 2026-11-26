import { describe, expect, it } from 'vitest';
import { createEdgeLatch } from '../input/core';
import { createFrameLoop, MAX_BANK_SECONDS } from './frameLoop';

const DT = 1 / 60;

interface Polled {
  action: boolean;
}

/** A loop wired to a spy: records the input each fixed step saw, no browser anywhere. */
function rig(opts: { contextLost?: () => boolean } = {}) {
  const press = createEdgeLatch();
  const seen: Polled[] = [];
  const loop = createFrameLoop<Polled>({
    dt: DT,
    poll: () => ({ action: press.consume() }),
    step: (polled) => void seen.push(polled),
    contextLost: opts.contextLost ?? (() => false),
    startAt: 0,
  });
  /** Frames at `hz` from `from` ms for `seconds`; returns the last alpha. */
  const run = (hz: number, seconds: number, from = 0): number => {
    const gap = 1000 / hz;
    let alpha = 0;
    for (let t = from + gap; t <= from + seconds * 1000 + 1e-6; t += gap) alpha = loop.frame(t);
    return alpha;
  };
  return { loop, press, seen, run };
}

/** The loop exactly as `main.ts` had it, kept here as the reference the extraction must match. */
function legacy(frames: readonly number[], lost: (i: number) => boolean = () => false) {
  let last = 0;
  let bank = 0;
  const steps: number[] = [];
  frames.forEach((now, i) => {
    bank = Math.min(0.25, bank + (now - last) / 1000);
    last = now;
    if (lost(i)) bank = 0;
    let n = 0;
    while (bank >= DT) {
      n += 1;
      bank -= DT;
    }
    steps.push(n);
  });
  return { steps, alpha: bank / DT };
}

describe('frame loop: fixed steps at any refresh rate', () => {
  it.each([30, 60, 120, 144])('%i Hz: ten seconds make 600 steps (±1)', (hz) => {
    const { seen, run } = rig();
    run(hz, 10);
    expect(Math.abs(seen.length - 600)).toBeLessThanOrEqual(1);
  });

  it.each([30, 60, 120, 144])('%i Hz: step counts match the loop main.ts had', (hz) => {
    const { loop } = rig();
    const frames: number[] = [];
    for (let t = 1000 / hz; t <= 3000; t += 1000 / hz) frames.push(t);
    const reference = legacy(frames);
    const counts: number[] = [];
    let total = 0;
    for (const now of frames) {
      const before = total;
      loop.frame(now);
      total = loop.stepsTaken;
      counts.push(total - before);
    }
    expect(counts).toEqual(reference.steps);
  });

  it('30 Hz frames take two steps each, 144 Hz frames none or one', () => {
    const slow = rig();
    slow.run(30, 1);
    const per30 = slow.loop.stepsTaken / 30;
    expect(per30).toBeCloseTo(2, 0);
    const fast = rig();
    let max = 0;
    for (let i = 1; i <= 144; i++) {
      const before = fast.loop.stepsTaken;
      fast.loop.frame((i * 1000) / 144);
      max = Math.max(max, fast.loop.stepsTaken - before);
    }
    expect(max).toBe(1);
  });

  it('reports how far the frame sits between two steps, in 0..1', () => {
    const { loop } = rig();
    for (let t = 7; t < 500; t += 7) {
      const alpha = loop.frame(t);
      expect(alpha).toBeGreaterThanOrEqual(0);
      expect(alpha).toBeLessThan(1);
    }
  });
});

describe('frame loop: a stall', () => {
  it('never simulates more than a quarter second of a long gap', () => {
    const { loop, seen } = rig();
    loop.frame(10_000);
    expect(MAX_BANK_SECONDS).toBe(0.25);
    expect(seen.length).toBeGreaterThanOrEqual(14);
    expect(seen.length).toBeLessThanOrEqual(15);
    expect(seen.length).toBe(legacy([10_000]).steps[0]);
  });

  it('carries on normally after the stall', () => {
    const { loop, seen, run } = rig();
    loop.frame(10_000);
    const after = seen.length;
    run(60, 1, 10_000);
    expect(Math.abs(seen.length - after - 60)).toBeLessThanOrEqual(1);
  });
});

describe('frame loop: one action press, one action', () => {
  it('fires once when a single frame takes several steps', () => {
    const { loop, press, seen } = rig();
    press.set(true);
    loop.frame(100); // six steps in one frame
    expect(seen.length).toBeGreaterThanOrEqual(5);
    expect(seen.filter((s) => s.action)).toHaveLength(1);
    expect(seen[0]?.action).toBe(true);
  });

  it('is not dropped by a frame with no steps: the next frame takes it', () => {
    const { loop, press, seen } = rig();
    loop.frame(10); // 10 ms: no step yet
    expect(seen).toHaveLength(0);
    press.set(true);
    loop.frame(14); // 4 ms later, still under one step
    expect(seen).toHaveLength(0);
    loop.frame(20);
    expect(seen).toHaveLength(1);
    expect(seen[0]?.action).toBe(true);
  });

  it('delivers one press to every frame that takes a step, and none twice', () => {
    const { loop, press, seen } = rig();
    let t = 0;
    const frames: number[] = [];
    for (const gap of [7, 7, 40, 7, 16, 90, 7, 7, 7, 33]) {
      press.set(true);
      t += gap;
      frames.push(t);
      loop.frame(t);
      press.set(false);
    }
    // A press made on a frame with no step waits and merges with the next frame's.
    const stepFrames = legacy(frames).steps.filter((n) => n > 0).length;
    expect(seen.filter((s) => s.action)).toHaveLength(stepFrames);
    expect(seen.filter((s) => s.action).length).toBeGreaterThan(3);
  });
});

describe('frame loop: losing the GPU context', () => {
  it('takes no steps while the context is lost, and no burst when it returns', () => {
    let lost = false;
    const { loop, seen, run } = rig({ contextLost: () => lost });
    run(60, 1);
    const before = seen.length;
    lost = true;
    run(60, 5, 1000);
    expect(seen.length).toBe(before);
    lost = false;
    run(60, 1, 6000);
    expect(Math.abs(seen.length - before - 60)).toBeLessThanOrEqual(1);
    expect(loop.stepsTaken).toBe(seen.length);
  });

  it('matches the old loop, which also emptied the bank on a lost frame', () => {
    const frames = Array.from({ length: 60 }, (_, i) => (i + 1) * 16.7);
    const lost = (i: number): boolean => i >= 20 && i < 40;
    let isLost = false;
    let index = 0;
    const press = createEdgeLatch();
    const loop = createFrameLoop<Polled>({
      dt: DT,
      poll: () => ({ action: press.consume() }),
      step: () => undefined,
      contextLost: () => isLost,
      startAt: 0,
    });
    const counts: number[] = [];
    for (const now of frames) {
      isLost = lost(index++);
      const before = loop.stepsTaken;
      loop.frame(now);
      counts.push(loop.stepsTaken - before);
    }
    expect(counts).toEqual(legacy(frames, lost).steps);
  });
});

describe('frame loop: pause and resume', () => {
  it('takes no steps and polls no input while paused', () => {
    const { loop, press, seen, run } = rig();
    run(60, 1);
    const before = seen.length;
    loop.pause();
    press.set(true);
    run(60, 3, 1000);
    expect(seen.length).toBe(before);
    expect(loop.paused).toBe(true);
  });

  it('does not burst when resumed, however long the pause was', () => {
    const { loop, seen, run } = rig();
    run(60, 1);
    loop.pause();
    loop.frame(60_000);
    loop.resume();
    const before = seen.length;
    loop.frame(60_000 + 1000 / 60);
    expect(seen.length - before).toBeLessThanOrEqual(1);
  });

  it('resumes with an empty step bank, so the first frame draws at the last step', () => {
    const { loop, run } = rig();
    run(144, 1);
    loop.pause();
    loop.frame(5000);
    loop.resume();
    expect(loop.frame(5001)).toBe(0);
  });

  it('keeps its press for after the pause when the press came in while paused', () => {
    // The controller flushes held input on resume; the loop itself must not eat the press.
    const { loop, press, seen } = rig();
    loop.pause();
    press.set(true);
    loop.frame(100);
    loop.resume();
    loop.frame(120); // the first frame back owes nothing
    loop.frame(140);
    expect(seen.filter((s) => s.action)).toHaveLength(1);
  });

  it('pausing twice and resuming twice is harmless', () => {
    const { loop, seen, run } = rig();
    loop.pause();
    loop.pause();
    run(60, 1);
    loop.resume();
    loop.resume();
    run(60, 1, 1000);
    expect(Math.abs(seen.length - 60)).toBeLessThanOrEqual(1);
  });
});
