import { describe, expect, it } from 'vitest';
import { combineInputs } from './combine';
import type { InputSource, InputState } from './core';

function fake(state: InputState) {
  const log = { polled: 0, disposed: false, dt: -1 };
  const src: InputSource = {
    poll(dt) {
      log.polled++;
      log.dt = dt;
      return state;
    },
    dispose() {
      log.disposed = true;
    },
  };
  return { src, log };
}

describe('combineInputs', () => {
  it('takes the steer with the largest magnitude and ORs actions', () => {
    const a = fake({ steer: -0.8, actionPressed: false });
    const b = fake({ steer: 0.3, actionPressed: true });
    const c = combineInputs(a.src, b.src);
    expect(c.poll(0.016)).toEqual({ steer: -0.8, actionPressed: true });
    expect(a.log.dt).toBe(0.016);
  });
  it('polls every source even when an earlier one already pressed', () => {
    const a = fake({ steer: 0, actionPressed: true });
    const b = fake({ steer: 0, actionPressed: true });
    combineInputs(a.src, b.src).poll(0.01);
    expect(b.log.polled).toBe(1);
  });
  it('is neutral with no sources', () => {
    expect(combineInputs().poll(0.1)).toEqual({ steer: 0, actionPressed: false });
  });
  it('disposes all sources', () => {
    const a = fake({ steer: 0, actionPressed: false });
    const b = fake({ steer: 0, actionPressed: false });
    combineInputs(a.src, b.src).dispose();
    expect(a.log.disposed && b.log.disposed).toBe(true);
  });
});
