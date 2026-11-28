import { describe, expect, it } from 'vitest';
import {
  lapLength,
  nextAhead,
  occurrences,
  padAt,
  validateCourse,
  type CourseDefinition,
} from './index';
import { loopCourse } from '../test/loopCourse';

const withPad = (laps: number): CourseDefinition => {
  const base = loopCourse(laps);
  return { ...base, pieces: [...base.pieces, { kind: 'pad', id: 'pad-a', from: 60, to: 140 }] };
};

describe('launch pads as course pieces', () => {
  it('shift per lap exactly as a bale row does, each showing with its own name', () => {
    const two = withPad(2);
    const length = lapLength(two);
    const shown = occurrences(two, 'pad');
    expect(shown.map((p) => [p.occurrence, p.lap, p.from, p.to])).toEqual([
      ['pad-a#0', 0, 60, 140],
      ['pad-a#1', 1, 60 + length, 140 + length],
    ]);
    const bales = occurrences(two, 'bales');
    expect(bales[1]!.from - bales[0]!.from).toBe(length);
    expect(shown[1]!.from - shown[0]!.from).toBe(length);
    expect(shown[1]!.to - shown[0]!.to).toBe(length);
  });

  it('are met where they begin', () => {
    expect(nextAhead(withPad(1), 'pad', 0)?.occurrence).toBe('pad-a#0');
    expect(nextAhead(withPad(1), 'pad', 61)).toBeUndefined();
  });

  it('must lie within a lap and run forward', () => {
    const base = loopCourse(1);
    const pad = (from: number, to: number): CourseDefinition => ({
      ...base,
      pieces: [...base.pieces, { kind: 'pad', id: 'p', from, to }],
    });
    expect(() => validateCourse(pad(10, 50))).not.toThrow();
    expect(() => validateCourse(pad(50, 10))).toThrow(/order/);
    expect(() => validateCourse(pad(10, 401))).toThrow(/within one lap/);
  });

  it('are asked about by place, on every lap, ends included', () => {
    const two = withPad(2);
    const length = lapLength(two);
    expect(padAt(two, 59.9)).toBeNull();
    expect(padAt(two, 60)?.occurrence).toBe('pad-a#0');
    expect(padAt(two, 140)?.occurrence).toBe('pad-a#0');
    expect(padAt(two, 140.1)).toBeNull();
    expect(padAt(two, length + 100)?.occurrence).toBe('pad-a#1');
    expect(padAt(loopCourse(1), 100)).toBeNull();
  });
});
