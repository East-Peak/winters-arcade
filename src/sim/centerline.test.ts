import { describe, expect, it } from 'vitest';
import { bust, isHeld, newPenalty, tickPenalty } from './penalty';
import { TUNING } from './tuning';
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
    expect(more.state).toEqual({ timeOver: 0, reported: 'none' }); // re-armed
  });
  it('re-arms after an offense: staying over the line offends again every > 0.5 s', () => {
    const { events } = run(fresh, 50, over()); // 5 s at dt 0.1
    expect(events.length).toBeGreaterThanOrEqual(7);
    expect(new Set(events)).toEqual(new Set(['offense']));
  });
  it('20 s over the line with the moto close ends disqualified', () => {
    let c: CenterlineState = fresh;
    let p = newPenalty();
    const dt = 1 / 60;
    for (let i = 0; i < 1200; i++) {
      const r = stepCenterline(c, { d: -3.5, motoDistance: 10, dt });
      c = r.state;
      if (r.event === 'offense') p = bust(p);
      p = tickPenalty(p, dt);
    }
    expect(p.busts).toBeGreaterThanOrEqual(3);
    expect(p.disqualified).toBe(true);
    expect(isHeld(p) || p.busts >= 3).toBe(true);
  });
  it('dithering (30 frames over, 1 frame back in lane) is still punished', () => {
    let c: CenterlineState = fresh;
    const offenses: string[] = [];
    for (let k = 0; k < 10; k++) {
      for (let i = 0; i < 31; i++) {
        const d = i < 30 ? -3.5 : 0;
        const r = stepCenterline(c, { d, motoDistance: 10, dt: 1 / 60 });
        c = r.state;
        if (r.event) offenses.push(r.event);
      }
    }
    expect(offenses.length).toBeGreaterThanOrEqual(1);
  });
  it('time in lane decays the clock at 1 s/s and only then clears the report', () => {
    const far = run(fresh, 6, { d: -1, motoDistance: 100, dt: 0.1 }).state; // closeCall, 0.6 s
    expect(far.reported).toBe('closeCall');
    const part = stepCenterline(far, { d: 0, motoDistance: 100, dt: 0.2 });
    expect(part.state.timeOver).toBeCloseTo(0.4, 12);
    expect(part.state.reported).toBe('closeCall');
    const full = stepCenterline(part.state, { d: 0, motoDistance: 100, dt: 0.4 });
    expect(full.state).toEqual({ timeOver: 0, reported: 'none' });
  });
  it('ignores non-finite or non-positive dt', () => {
    const s: CenterlineState = { timeOver: 0.4, reported: 'none' };
    for (const dt of [0, -1, NaN, Infinity]) {
      expect(stepCenterline(s, { d: -1, motoDistance: 10, dt })).toEqual({ state: s, event: null });
    }
  });
  it('moto at exactly motoRange counts as in range; just beyond it is a closeCall', () => {
    const edge = TUNING.centerline.motoRange;
    expect(edge).toBe(40);
    expect(run(fresh, 8, { d: -1, motoDistance: edge, dt: 0.1 }).events).toEqual(['offense']);
    expect(run(fresh, 8, { d: -1, motoDistance: edge + 0.01, dt: 0.1 }).events).toEqual([
      'closeCall',
    ]);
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
    expect(run(near.state, 5, { d: -1, motoDistance: 100, dt: 0.1 }).events).not.toContain(
      'offense',
    );
  });
  it('a full clear of the line resets, so a new excursion can report again', () => {
    const first = run(fresh, 8, over());
    const back = stepCenterline(first.state, { d: 0.5, motoDistance: 10, dt: 1 });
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
