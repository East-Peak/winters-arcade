import { describe, expect, it } from 'vitest';
import {
  effortKey,
  formatDistance,
  formatGapAhead,
  formatGapInline,
  formatGradient,
  formatRiderGap,
  formatTag,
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
  it('formats the gap ahead, or LEADING', () => {
    expect(formatGapAhead(1.2)).toBe('GAP +1.2 s');
    expect(formatGapAhead(null)).toBe('LEADING');
    expect(formatGapAhead(0.04)).toBe('GAP 0.0 s');
  });
  it('formats rider gaps with a sign, one decimal, and a real minus', () => {
    expect(formatRiderGap(1.2)).toBe('+1.2');
    expect(formatRiderGap(-0.44)).toBe('−0.4');
    expect(formatRiderGap(12)).toBe('+12.0');
    expect(formatRiderGap(-0.04)).toBe('0.0');
    expect(formatRiderGap(0)).toBe('0.0');
    expect(formatRiderGap(-0)).toBe('0.0');
  });
});

describe('formatTag', () => {
  it('floors whole seconds with a minimum of 2', () => {
    expect(formatTag(4.9, false)).toBe('+4 s OFF THE FRONT');
    expect(formatTag(1.4, false)).toBe('+2 s OFF THE FRONT');
  });
  it('speaks to the player in the second person', () => {
    expect(formatTag(4.2, true)).toBe("YOU'RE AWAY +4 s");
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
      expect(formatGapAhead(bad)).toBe('GAP \u2014');
      expect(formatDistance(bad, 5)).toBe('KOM \u2014');
      expect(formatDistance(null, bad)).toBe('FINISH \u2014');
      expect(formatTag(bad, false)).toBe('\u2014 OFF THE FRONT');
      expect(formatTag(bad, true)).toBe("YOU'RE AWAY \u2014");
    }
    expect(gradientTone(NaN)).toBe('');
  });
});

describe('formatGapInline', () => {
  it('is the gap to the rider ahead when one is within 9.9 s, else nothing', () => {
    expect(formatGapInline(1.2)).toBe('\u00b7 +1.2 s');
    expect(formatGapInline(9.9)).toBe('\u00b7 +9.9 s');
    expect(formatGapInline(9.96)).toBe('');
    expect(formatGapInline(12)).toBe('');
    expect(formatGapInline(null)).toBe('');
    expect(formatGapInline(NaN)).toBe('');
  });
});
