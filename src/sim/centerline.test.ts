import { describe, expect, it } from 'vitest';
import { stepCenterline, type CenterlineState } from './centerline';

const fresh: CenterlineState = Object.freeze({ timeOver: 0, reported: 'none' });
const over = (d = -1) => ({ d, motoDistance: 10, dt: 0.1 });

/** Steps with the same input `n` times, collecting events. */
function run(
  start: CenterlineState,
  n: number,
  input: { d: number; motoDistance: number; dt: number },
) {
  let state = start;
  const events: (string | null)[] = [];
  for (let i = 0; i < n; i++) {
    const r = stepCenterline(state, input);
    state = r.state;
    events.push(r.event);
  }
  return { state, events: events.filter((e) => e !== null) };
}

describe('stepCenterline', () => {
  it('d exactly -0.3 is not over the line', () => {
    const r = stepCenterline(fresh, { d: -0.3, motoDistance: 0, dt: 10 });
    expect(r).toEqual({ state: fresh, event: null });
  });
  it('d just past -0.3 starts the clock', () => {
    const r = stepCenterline(fresh, { d: -0.3001, motoDistance: 0, dt: 0.2 });
    expect(r.state.timeOver).toBeCloseTo(0.2, 12);
    expect(r.event).toBeNull();
  });
  it('exactly 0.5 s over is not yet an offense; just beyond is', () => {
    const half = stepCenterline(fresh, { d: -1, motoDistance: 10, dt: 0.5 });
    expect(half.event).toBeNull();
    const more = stepCenterline(half.state, { d: -1, motoDistance: 10, dt: 0.001 });
    expect(more.event).toBe('offense');
    expect(more.state.reported).toBe('offense');
  });
  it('offense is reported once per excursion', () => {
    expect(run(fresh, 50, over()).events).toEqual(['offense']);
  });
  it('moto at exactly 60 m counts as in range; 60.01 m is a closeCall', () => {
    expect(run(fresh, 8, { d: -1, motoDistance: 60, dt: 0.1 }).events).toEqual(['offense']);
    expect(run(fresh, 8, { d: -1, motoDistance: 60.01, dt: 0.1 }).events).toEqual(['closeCall']);
  });
  it('treats a moto behind (negative distance) by magnitude', () => {
    expect(run(fresh, 8, { d: -1, motoDistance: -30, dt: 0.1 }).events).toEqual(['offense']);
  });
  it('closeCall fires once, then upgrades to a single offense if the moto closes in', () => {
    const far = run(fresh, 20, { d: -1, motoDistance: 100, dt: 0.1 });
    expect(far.events).toEqual(['closeCall']);
    expect(far.state.reported).toBe('closeCall');
    const near = run(far.state, 5, over());
    expect(near.events).toEqual(['offense']);
    expect(run(near.state, 5, { d: -1, motoDistance: 100, dt: 0.1 }).events).toEqual([]);
  });
  it('coming back to d >= -0.3 resets, so a new excursion can report again', () => {
    const first = run(fresh, 8, over());
    const back = stepCenterline(first.state, { d: 0.5, motoDistance: 10, dt: 0.1 });
    expect(back.state).toEqual({ timeOver: 0, reported: 'none' });
    expect(run(back.state, 8, over()).events).toEqual(['offense']);
  });
  it('no event for brief excursions', () => {
    expect(run(fresh, 5, over()).events).toEqual([]);
  });
  it('does not mutate the input state', () => {
    stepCenterline(fresh, over());
    expect(fresh).toEqual({ timeOver: 0, reported: 'none' });
  });
});
