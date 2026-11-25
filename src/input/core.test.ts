import { describe, expect, it } from 'vitest';
import { approachSteer, createEdgeLatch, steerTarget } from './core';

describe('steerTarget', () => {
  it('maps button states to a direction', () => {
    expect(steerTarget(true, false)).toBe(-1);
    expect(steerTarget(false, true)).toBe(1);
    expect(steerTarget(false, false)).toBe(0);
    expect(steerTarget(true, true)).toBe(0);
  });
});

describe('approachSteer', () => {
  it('moves away from zero at the attack rate', () => {
    expect(approachSteer(0, 1, 0.1)).toBeCloseTo(0.6, 9);
    expect(approachSteer(0, -1, 0.1)).toBeCloseTo(-0.6, 9);
  });
  it('returns to zero at the release rate', () => {
    expect(approachSteer(1, 0, 0.05)).toBeCloseTo(0.55, 9);
    expect(approachSteer(-1, 0, 0.05)).toBeCloseTo(-0.55, 9);
  });
  it('reversing direction uses the attack rate', () => {
    expect(approachSteer(1, -1, 0.1)).toBeCloseTo(0.4, 9);
  });
  it('never overshoots', () => {
    expect(approachSteer(0.9, 1, 1)).toBe(1);
    expect(approachSteer(0.1, 0, 1)).toBe(0);
    expect(approachSteer(-0.1, 0, 1)).toBe(0);
    expect(approachSteer(0, 1, 100)).toBe(1);
  });
  it('honours custom rates', () => {
    expect(approachSteer(0, 1, 0.1, { attack: 1, release: 1 })).toBeCloseTo(0.1, 9);
  });
  it('is dt-independent', () => {
    const cases: Array<[number, number]> = [
      [0, 1],
      [1, 0],
      [-0.5, 1],
      [0.3, -1],
    ];
    for (const [from, to] of cases) {
      let stepped = from;
      for (let i = 0; i < 10; i++) stepped = approachSteer(stepped, to, 0.01);
      expect(Math.abs(stepped - approachSteer(from, to, 0.1))).toBeLessThan(1e-6);
    }
  });
  it('ignores non-positive dt', () => {
    expect(approachSteer(0.3, 1, 0)).toBe(0.3);
    expect(approachSteer(0.3, 1, -1)).toBe(0.3);
  });
});

describe('createEdgeLatch', () => {
  it('reports a press once on the next poll', () => {
    const l = createEdgeLatch();
    expect(l.consume()).toBe(false);
    l.set(true);
    expect(l.consume()).toBe(true);
    expect(l.consume()).toBe(false);
  });
  it('reports a press released before the poll', () => {
    const l = createEdgeLatch();
    l.set(true);
    l.set(false);
    expect(l.consume()).toBe(true);
  });
  it('does not repeat while held', () => {
    const l = createEdgeLatch();
    l.set(true);
    l.consume();
    l.set(true);
    expect(l.consume()).toBe(false);
    l.set(false);
    l.set(true);
    expect(l.consume()).toBe(true);
  });
  it('reset drops a pending press and the held state', () => {
    const l = createEdgeLatch();
    l.set(true);
    l.reset();
    expect(l.consume()).toBe(false);
    l.set(true);
    expect(l.consume()).toBe(true);
  });
});
