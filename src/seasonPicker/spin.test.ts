import { expect, it } from 'vitest';
import { spin, kick, initialSpin } from './spin';
it('starts at the mock idle speed, eases velocity before advancing angle, and is pure', () => {
  const state = initialSpin();
  expect(state).toMatchObject({ angle: 0, velocity: 0.5, enter: 1, direction: 1 });
  const next = spin(state, 0.02);
  expect(next.velocity).toBeCloseTo(0.4955);
  expect(next.angle).toBeCloseTo(0.00991);
  expect(state.angle).toBe(0);
});
it.each([-1, 1] as const)(
  'kicks in direction %s and finishes the cubic entrance at 450 ms',
  (direction) => {
    const state = kick({ ...initialSpin(), angle: 2 }, direction);
    expect(state).toMatchObject({ angle: 2, velocity: 15 * direction, enter: 0, direction });
    const half = spin(state, 0.225);
    expect(half.enter).toBeCloseTo(0.875);
    expect(half.velocity).toBeCloseTo(15 * direction + (0.45 - 15 * direction) * 0.225);
    expect(spin(half, 0.225).enter).toBe(1);
    expect(spin(state, 10).enter).toBe(1);
    expect(spin(state, 0).angle).toBe(2);
  },
);
it('settles toward positive idle rotation after a reverse kick', () => {
  let s = kick(initialSpin(), -1);
  for (let i = 0; i < 200; i++) s = spin(s, 0.05);
  expect(s.velocity).toBeCloseTo(0.45);
  expect(kick(s, 1).enter).toBe(0);
});
it.each([-1, NaN, Infinity])('rejects invalid elapsed time %s', (dt) => {
  expect(() => spin(initialSpin(), dt)).toThrow(RangeError);
});
