import { describe, expect, it } from 'vitest';
import { DEAD_PX, FULL_PX, dragSteer } from './touchModel';
import { createTouchModel, type TouchModel } from './touchModel';

describe('dragSteer: relative drag from where the thumb came down', () => {
  it('is neutral inside 6 px, one step past it, half at 23 px, full lock at 40 and beyond', () => {
    expect(DEAD_PX).toBe(6);
    expect(FULL_PX).toBe(40);
    expect(dragSteer(0)).toBe(0);
    expect(dragSteer(6)).toBe(0);
    expect(dragSteer(-6)).toBe(0);
    expect(dragSteer(7)).toBeCloseTo(1 / 34, 12);
    expect(dragSteer(-7)).toBeCloseTo(-1 / 34, 12);
    expect(dragSteer(23)).toBeCloseTo(0.5, 12);
    expect(dragSteer(-23)).toBeCloseTo(-0.5, 12);
    expect(dragSteer(40)).toBe(1);
    expect(dragSteer(-40)).toBe(-1);
    expect(dragSteer(80)).toBe(1);
    expect(dragSteer(-80)).toBe(-1);
  });
  it('never signs a zero', () => expect(Object.is(dragSteer(-3), -0)).toBe(false));
});

const SPLIT = 120;
const settle = (m: TouchModel) => {
  let s = m.poll(0);
  for (let i = 0; i < 60; i++) s = m.poll(0.05);
  return s;
};
const NEUTRAL = { steer: 0, actionPressed: false, ease: false, push: false };

describe('steering by drag', () => {
  it('a thumb coming down is neutral, wherever it lands', () => {
    for (const x of [50, 120, 180]) {
      const m = createTouchModel('drag');
      m.down(1, x, 'steer', SPLIT);
      expect(settle(m).steer).toBe(0);
    }
  });
  it('follows dx from the fixed origin: half at 23 px, full at 40', () => {
    const m = createTouchModel('drag');
    m.down(1, 100, 'steer', SPLIT);
    m.move(1, 123);
    expect(settle(m).steer).toBeCloseTo(0.5, 9);
    m.move(1, 60);
    expect(settle(m).steer).toBe(-1);
  });
  it('the origin never migrates: back to where it came down is neutral again', () => {
    const m = createTouchModel('drag');
    m.down(1, 100, 'steer', SPLIT);
    m.move(1, 200);
    settle(m);
    m.move(1, 104);
    expect(settle(m).steer).toBe(0);
    expect(m.view().steer?.x0).toBe(100);
  });
  it('vertical movement is ignored (the model never sees y)', () => {
    const m = createTouchModel('drag');
    m.down(1, 100, 'steer', SPLIT);
    m.move(1, 100);
    expect(settle(m).steer).toBe(0);
  });
  it('slews at the shared rates whatever the step: one 0.1 s step equals ten 0.01 s steps', () => {
    const a = createTouchModel('drag');
    const b = createTouchModel('drag');
    for (const m of [a, b]) {
      m.down(1, 100, 'steer', SPLIT);
      m.move(1, 140);
    }
    const one = a.poll(0.1).steer;
    let ten = 0;
    for (let i = 0; i < 10; i++) ten = b.poll(0.01).steer;
    expect(one).toBeCloseTo(ten, 12);
    expect(one).toBeCloseTo(0.6, 12);
  });
  it('releasing from full lock is back at zero within 112 ms', () => {
    const m = createTouchModel('drag');
    m.down(1, 100, 'steer', SPLIT);
    m.move(1, 140);
    expect(settle(m).steer).toBe(1);
    m.end(1);
    let s = 1;
    for (let t = 0; t < 0.112; t += 0.016) s = m.poll(0.016).steer;
    expect(s).toBe(0);
  });
  it('the first thumb owns steering; another finger there is ignored until it lifts, and never takes over', () => {
    const m = createTouchModel('drag');
    m.down(1, 100, 'steer', SPLIT);
    m.down(2, 150, 'steer', SPLIT);
    m.move(2, 300);
    expect(settle(m).steer).toBe(0);
    m.end(1);
    m.move(2, 0);
    expect(settle(m).steer).toBe(0);
    m.down(3, 100, 'steer', SPLIT);
    m.move(3, 60);
    expect(settle(m).steer).toBe(-1);
  });
});

describe('steering by buttons (?steer=buttons)', () => {
  it('left of the split steers left, right of it right, full lock', () => {
    const m = createTouchModel('buttons');
    m.down(1, 60, 'steer', SPLIT);
    expect(settle(m).steer).toBe(-1);
    m.end(1);
    m.down(2, 180, 'steer', SPLIT);
    expect(settle(m).steer).toBe(1);
  });
  it('rocking across the split flips after 8 px, not before', () => {
    const m = createTouchModel('buttons');
    m.down(1, 60, 'steer', SPLIT);
    m.move(1, SPLIT + 3);
    expect(settle(m).steer).toBe(-1);
    m.move(1, SPLIT + 20);
    expect(settle(m).steer).toBe(1);
    m.move(1, SPLIT - 3);
    expect(settle(m).steer).toBe(1);
  });
});

describe('effort and action: the right thumb', () => {
  it('PUSH held pushes, EASE held eases, EASE beats PUSH, release is normal effort', () => {
    const m = createTouchModel('drag');
    m.down(1, 0, 'push', SPLIT);
    expect(m.poll(0.05)).toMatchObject({ push: true, ease: false });
    m.down(2, 0, 'ease', SPLIT);
    expect(m.poll(0.05)).toMatchObject({ push: false, ease: true });
    m.end(2);
    expect(m.poll(0.05)).toMatchObject({ push: true, ease: false });
    m.end(1);
    expect(m.poll(0.05)).toEqual(NEUTRAL);
  });
  it('two thumbs: steering with each right-hand job', () => {
    for (const job of ['push', 'ease', 'action'] as const) {
      const m = createTouchModel('drag');
      m.setActionEnabled(true);
      m.down(1, 100, 'steer', SPLIT);
      m.move(1, 140);
      m.down(2, 0, job, SPLIT);
      const s = m.poll(1);
      expect(s.steer, job).toBe(1);
      expect(s.push, job).toBe(job === 'push');
      expect(s.ease, job).toBe(job === 'ease');
      expect(s.actionPressed, job).toBe(job === 'action');
    }
  });
  it('an enabled action fires once on down, never again while held', () => {
    const m = createTouchModel('drag');
    m.setActionEnabled(true);
    m.down(1, 0, 'action', SPLIT);
    expect(m.poll(0.05).actionPressed).toBe(true);
    expect(m.poll(0.05).actionPressed).toBe(false);
    m.setActionEnabled(false);
    m.setActionEnabled(true);
    expect(m.poll(0.05).actionPressed).toBe(false);
  });
  it('a tap released before the poll still counts', () => {
    const m = createTouchModel('drag');
    m.setActionEnabled(true);
    m.down(1, 0, 'action', SPLIT);
    m.end(1);
    expect(m.poll(0.05).actionPressed).toBe(true);
  });
  it('a touch that began on a disabled action never fires, even when it lights up under the finger', () => {
    const m = createTouchModel('drag');
    m.down(1, 0, 'action', SPLIT);
    expect(m.poll(0.05).actionPressed).toBe(false);
    m.setActionEnabled(true);
    expect(m.poll(0.05).actionPressed).toBe(false);
    m.end(1);
    m.down(2, 0, 'action', SPLIT);
    expect(m.poll(0.05).actionPressed).toBe(true);
  });
});

describe('one touch, one job', () => {
  it('no touch changes job by moving: the model takes no region on move', () => {
    const m = createTouchModel('drag');
    m.down(1, 0, 'push', SPLIT);
    m.move(1, 500);
    expect(settle(m)).toMatchObject({ steer: 0, push: true });
  });
  it('a touch that starts in a dead area does nothing until it lifts, and never acquires a control', () => {
    const m = createTouchModel('drag');
    m.setActionEnabled(true);
    m.down(1, 0, null, SPLIT);
    m.move(1, 300);
    expect(settle(m)).toEqual(NEUTRAL);
    // A second down from the same finger without an end is a duplicate, not a new job.
    m.down(1, 100, 'steer', SPLIT);
    m.move(1, 200);
    expect(settle(m)).toEqual(NEUTRAL);
  });
  it('one owner per effort control: a second finger on PUSH or EASE is dead', () => {
    const m = createTouchModel('drag');
    m.down(1, 0, 'ease', SPLIT);
    m.down(2, 0, 'ease', SPLIT);
    m.end(1);
    expect(m.poll(0.05).ease).toBe(false);
  });
  it('out-of-order releases, duplicate ends and unknown ids are harmless', () => {
    const m = createTouchModel('drag');
    m.down(1, 100, 'steer', SPLIT);
    m.down(2, 0, 'push', SPLIT);
    m.end(9);
    m.move(9, 0);
    m.end(1);
    m.end(1);
    expect(settle(m)).toMatchObject({ steer: 0, push: true });
    m.end(2);
    m.end(2);
    expect(settle(m)).toEqual(NEUTRAL);
  });
});

describe('clearing', () => {
  it('drops every finger, the pending press and the smoothed steering at once; old fingers never revive', () => {
    const m = createTouchModel('drag');
    m.setActionEnabled(true);
    m.down(1, 100, 'steer', SPLIT);
    m.move(1, 140);
    settle(m);
    m.down(2, 0, 'action', SPLIT);
    m.down(3, 0, 'push', SPLIT);
    m.clear();
    expect(m.poll(0)).toEqual(NEUTRAL);
    m.move(1, 200);
    expect(settle(m)).toEqual(NEUTRAL);
    expect(m.view()).toEqual({ steer: null, push: false, ease: false, action: false });
    // A fresh down works.
    m.down(4, 100, 'steer', SPLIT);
    m.move(4, 60);
    expect(settle(m).steer).toBe(-1);
  });
});
