import { describe, expect, it } from 'vitest';
import { formatGap, formatTime, ordinal } from './format';

describe('formatTime', () => {
  it('shows minutes, padded seconds and tenths', () => {
    expect(formatTime(83.42)).toBe('1:23.4');
    expect(formatTime(5)).toBe('0:05.0');
    expect(formatTime(0)).toBe('0:00.0');
  });
  it('carries rounding into the next second and minute', () => {
    expect(formatTime(59.96)).toBe('1:00.0');
    expect(formatTime(9.95)).toBe('0:10.0');
  });
  it('never shows a negative clock', () => {
    expect(formatTime(-3)).toBe('0:00.0');
  });
});

describe('ordinal', () => {
  it('handles the first six places and the teens', () => {
    expect([1, 2, 3, 4, 5, 6].map(ordinal)).toEqual(['1ST', '2ND', '3RD', '4TH', '5TH', '6TH']);
    expect([11, 12, 13, 21, 22].map(ordinal)).toEqual(['11TH', '12TH', '13TH', '21ST', '22ND']);
  });
});

describe('formatGap', () => {
  it('shows tenths with a plus sign', () => {
    expect(formatGap(2.34)).toBe('+2.3');
    expect(formatGap(0)).toBe('+0.0');
  });
});
