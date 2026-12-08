import { describe, expect, it } from 'vitest';
import { distanceParts, formatGap, formatGradient, formatSeconds, gradientTone } from './format';

describe('formatGradient', () => {
  it('writes a signed whole percent', () => {
    expect(formatGradient(0.08)).toBe('+8%');
    expect(formatGradient(-0.12)).toBe('−12%');
    expect(formatGradient(0)).toBe('0%');
  });
  it('rounds, and never shows a signed zero', () => {
    expect(formatGradient(0.004)).toBe('0%');
    expect(formatGradient(-0.004)).toBe('0%');
    expect(formatGradient(-0)).toBe('0%');
    expect(formatGradient(0.0551)).toBe('+6%');
    expect(formatGradient(-0.0551)).toBe('−6%');
  });
});

describe('gradientTone', () => {
  it('is hot at +6% and over, sky at -6% and under, plain otherwise', () => {
    expect(gradientTone(0.06)).toBe('hot');
    expect(gradientTone(0.0551)).toBe('hot'); // reads "+6%"
    expect(gradientTone(0.0549)).toBe('');
    expect(gradientTone(-0.06)).toBe('sky');
    expect(gradientTone(-0.0449)).toBe('');
    expect(gradientTone(0.16)).toBe('hot');
  });
});

describe('distanceParts', () => {
  it('counts down to the KOM until the summit, then to the finish', () => {
    expect(distanceParts(320, 900)).toEqual({ label: 'KOM IN', value: '320 m' });
    expect(distanceParts(null, 640)).toEqual({ label: 'FINISH IN', value: '640 m' });
  });
  it('rounds to 10 m and never goes negative', () => {
    expect(distanceParts(324, 0)).toEqual({ label: 'KOM IN', value: '320 m' });
    expect(distanceParts(325, 0)).toEqual({ label: 'KOM IN', value: '330 m' });
    expect(distanceParts(null, 3.2)).toEqual({ label: 'FINISH IN', value: '0 m' });
    expect(distanceParts(null, -4)).toEqual({ label: 'FINISH IN', value: '0 m' });
    expect(distanceParts(null, 1234)).toEqual({ label: 'FINISH IN', value: '1230 m' });
  });
});

describe('symmetric rounding', () => {
  it('rounds half away from zero on both sides, so a gap never reads differently by sign', () => {
    expect(formatSeconds(0.05)).toBe('0.1');
    expect(formatSeconds(-0.05)).toBe('0.1');
    expect(formatGradient(0.005)).toBe('+1%');
    expect(formatGradient(-0.005)).toBe('\u22121%');
    expect(formatGradient(0.0049)).toBe('0%');
    expect(formatGradient(-0.0049)).toBe('0%');
    expect(distanceParts(null, 5)).toEqual({ label: 'FINISH IN', value: '10 m' });
  });
});

describe('non-finite input', () => {
  it('renders an em dash, never NaN', () => {
    for (const bad of [NaN, Infinity, -Infinity]) {
      expect(formatGradient(bad)).toBe('\u2014');
      expect(formatSeconds(bad)).toBe('\u2014');
      expect(distanceParts(bad, 5)).toEqual({ label: 'KOM IN', value: '\u2014' });
      expect(distanceParts(null, bad)).toEqual({ label: 'FINISH IN', value: '\u2014' });
    }
    expect(gradientTone(NaN)).toBe('');
  });
});

describe('formatSeconds', () => {
  it('is unsigned, one decimal, never -0.0, and a dash for junk', () => {
    expect(formatSeconds(2.14)).toBe('2.1');
    expect(formatSeconds(-0)).toBe('0.0');
    expect(formatSeconds(-0.04)).toBe('0.0');
    expect(formatSeconds(0.05)).toBe('0.1');
    expect(formatSeconds(-0.05)).toBe('0.1');
    expect(formatSeconds(NaN)).toBe('\u2014');
  });
});

describe('formatGap', () => {
  it('is signed seconds with one decimal under a minute, + up the road and − behind', () => {
    expect(formatGap(12.5)).toBe('+12.5s');
    expect(formatGap(-0.9)).toBe('\u22120.9s');
    expect(formatGap(59.94)).toBe('+59.9s');
    expect(formatGap(-59.94)).toBe('\u221259.9s');
  });
  it('never shows a signed zero', () => {
    expect(formatGap(0)).toBe('0.0s');
    expect(formatGap(-0)).toBe('0.0s');
    expect(formatGap(0.04)).toBe('0.0s');
    expect(formatGap(-0.04)).toBe('0.0s');
  });
  it('reads minutes and seconds from a minute up, like the tick labels', () => {
    expect(formatGap(60)).toBe('+1:00');
    expect(formatGap(65)).toBe('+1:05');
    expect(formatGap(-300)).toBe('\u22125:00');
    expect(formatGap(300)).toBe('+5:00');
    expect(formatGap(-125.4)).toBe('\u22122:05');
  });
  it('rolls a gap that rounds to a minute into minutes, never "60.0s" or "1:60"', () => {
    expect(formatGap(59.96)).toBe('+1:00');
    expect(formatGap(-59.96)).toBe('\u22121:00');
    expect(formatGap(119.6)).toBe('+2:00');
  });
  it('is an empty string when there is no real gap', () => {
    expect(formatGap(NaN)).toBe('');
    expect(formatGap(Infinity)).toBe('');
  });
});
