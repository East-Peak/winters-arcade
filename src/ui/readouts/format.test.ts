import { describe, expect, it } from 'vitest';
import {
  effortKey,
  formatDistance,
  formatGradient,
  formatRiderGap,
  formatSeconds,
  gradientTone,
} from './format';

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

describe('formatDistance', () => {
  it('counts down to the KOM until the summit, then to the finish', () => {
    expect(formatDistance(320, 900)).toBe('KOM 320 m');
    expect(formatDistance(null, 640)).toBe('FINISH 640 m');
  });
  it('rounds to 10 m and never goes negative', () => {
    expect(formatDistance(324, 0)).toBe('KOM 320 m');
    expect(formatDistance(325, 0)).toBe('KOM 330 m');
    expect(formatDistance(null, 3.2)).toBe('FINISH 0 m');
    expect(formatDistance(null, -4)).toBe('FINISH 0 m');
    expect(formatDistance(null, 1234)).toBe('FINISH 1230 m');
  });
});

describe('gaps', () => {
  it('formats rider gaps with a sign, one decimal, and a real minus', () => {
    expect(formatRiderGap(1.2)).toBe('+1.2');
    expect(formatRiderGap(-0.44)).toBe('−0.4');
    expect(formatRiderGap(12)).toBe('+12.0');
    expect(formatRiderGap(-0.04)).toBe('0.0');
    expect(formatRiderGap(0)).toBe('0.0');
    expect(formatRiderGap(-0)).toBe('0.0');
  });
});

describe('effortKey', () => {
  it('a rider winding up shows the flame whatever their effort', () => {
    expect(effortKey('cruising', true)).toBe('rivet');
    expect(effortKey('working', false)).toBe('working');
  });
});

describe('symmetric rounding', () => {
  it('rounds half away from zero on both sides, so a gap never reads differently by sign', () => {
    expect(formatRiderGap(0.05)).toBe('+0.1');
    expect(formatRiderGap(-0.05)).toBe('\u22120.1');
    expect(formatGradient(0.005)).toBe('+1%');
    expect(formatGradient(-0.005)).toBe('\u22121%');
    expect(formatGradient(0.0049)).toBe('0%');
    expect(formatGradient(-0.0049)).toBe('0%');
    expect(formatDistance(null, 5)).toBe('FINISH 10 m');
  });
});

describe('non-finite input', () => {
  it('renders an em dash, never NaN', () => {
    for (const bad of [NaN, Infinity, -Infinity]) {
      expect(formatGradient(bad)).toBe('\u2014');
      expect(formatRiderGap(bad)).toBe('\u2014');
      expect(formatDistance(bad, 5)).toBe('KOM \u2014');
      expect(formatDistance(null, bad)).toBe('FINISH \u2014');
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
