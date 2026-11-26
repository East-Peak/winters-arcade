import { describe, expect, it } from 'vitest';
import { combineInputs } from './combine';
import type { InputSource, InputState } from './core';

function fake(state: InputState) {
  const log = { polled: 0, disposed: false, flushed: false, dt: -1 };
  const src: InputSource = {
    poll(dt) {
      log.polled++;
      log.dt = dt;
      return state;
    },
    flush() {
      log.flushed = true;
    },
    dispose() {
      log.disposed = true;
    },
  };
  return { src, log };
}

describe('combineInputs', () => {
  it('takes the steer with the largest magnitude and ORs actions', () => {
    const a = fake({ steer: -0.8, actionPressed: false, ease: false, push: false });
    const b = fake({ steer: 0.3, actionPressed: true, ease: false, push: false });
    const c = combineInputs(a.src, b.src);
    expect(c.poll(0.016)).toEqual({ steer: -0.8, actionPressed: true, ease: false, push: false });
    expect(a.log.dt).toBe(0.016);
  });
  it('polls every source even when an earlier one already pressed', () => {
    const a = fake({ steer: 0, actionPressed: true, ease: false, push: false });
    const b = fake({ steer: 0, actionPressed: true, ease: false, push: false });
    combineInputs(a.src, b.src).poll(0.01);
    expect(b.log.polled).toBe(1);
  });
  it('is neutral with no sources', () => {
    expect(combineInputs().poll(0.1)).toEqual({
      steer: 0,
      actionPressed: false,
      ease: false,
      push: false,
    });
  });
  it('disposes all sources', () => {
    const a = fake({ steer: 0, actionPressed: false, ease: false, push: false });
    const b = fake({ steer: 0, actionPressed: false, ease: false, push: false });
    combineInputs(a.src, b.src).dispose();
    expect(a.log.disposed && b.log.disposed).toBe(true);
  });
});

describe('combining ease', () => {
  it('eases if any source is easing', () => {
    const a = {
      poll: () => ({ steer: 0, actionPressed: false, ease: false, push: false }),
      flush: () => undefined,
      dispose: () => undefined,
    };
    const b = {
      poll: () => ({ steer: 0, actionPressed: false, ease: true, push: false }),
      flush: () => undefined,
      dispose: () => undefined,
    };
    expect(combineInputs(a, b).poll(0.016).ease).toBe(true);
    expect(combineInputs(a, a).poll(0.016).ease).toBe(false);
  });
  it('flushes every source', () => {
    const a = fake({ steer: 0, actionPressed: false, ease: false, push: false });
    const b = fake({ steer: 0, actionPressed: false, ease: false, push: false });
    combineInputs(a.src, b.src).flush();
    expect([a.log.flushed, b.log.flushed]).toEqual([true, true]);
  });
});
