import { describe, expect, it } from 'vitest';
import { createProfile } from './profile';

const ramp = [
  { s: 0, y: 10 },
  { s: 100, y: 20 },
  { s: 200, y: 50 },
];
const frame = { top: 20, bottom: 80 };

describe('createProfile', () => {
  it('maps the lowest sample to the bottom and the highest to the top', () => {
    const p = createProfile(ramp, 200, frame);
    expect(p.yAt(0)).toBe(80);
    expect(p.yAt(200)).toBe(20);
  });

  it('interpolates between samples', () => {
    const p = createProfile(ramp, 200, frame);
    // y=20 sits a quarter of the way up the 10..50 range
    expect(p.yAt(100)).toBeCloseTo(65, 6);
    expect(p.yAt(50)).toBeCloseTo(72.5, 6);
  });

  it('maps s to x as a percentage of the length, clamped to the ends', () => {
    const p = createProfile(ramp, 200, frame);
    expect(p.xAt(0)).toBe(0);
    expect(p.xAt(50)).toBe(25);
    expect(p.xAt(200)).toBe(100);
    expect(p.xAt(-30)).toBe(0);
    expect(p.xAt(5000)).toBe(100);
  });

  it('clamps y for s beyond the ends', () => {
    const p = createProfile(ramp, 200, frame);
    expect(p.yAt(9999)).toBe(20);
    expect(p.yAt(-5)).toBe(80);
  });

  it('draws a flat profile mid-frame instead of dividing by zero', () => {
    const flat = createProfile(
      [
        { s: 0, y: 40 },
        { s: 100, y: 40 },
      ],
      100,
      frame,
    );
    expect(flat.yAt(0)).toBe(50);
    expect(flat.yAt(60)).toBe(50);
    expect(flat.polygon).not.toContain('NaN');
  });

  it('emits a closed polygon along the baseline and an open line along the top', () => {
    const p = createProfile(ramp, 200, frame);
    expect(p.line).toBe('0,80 50,65 100,20');
    expect(p.polygon).toBe('0,80 50,65 100,20 100,100 0,100');
  });

  it('survives an empty profile', () => {
    const p = createProfile([], 100, frame);
    expect(p.yAt(10)).toBe(50);
    expect(p.line).toBe('');
  });
});
