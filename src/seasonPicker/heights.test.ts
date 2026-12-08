import { describe, expect, it } from 'vitest';
import { outlineScale, outlineHeight } from './heights';

describe('shared outline heights', () => {
  it('uses one multiplier and a pixel floor, without stretching each course independently', () => {
    const scale = outlineScale({ maxHeightM: 400 }, 80, 4);
    expect(scale).toEqual({ pixelsPerMeter: 0.2, floorPx: 4 });
    expect(outlineHeight(400, scale)).toBe(80);
    expect(outlineHeight(200, scale)).toBe(40);
    expect(outlineHeight(0, scale)).toBe(4);
    expect(outlineHeight(10, scale)).toBe(4);
  });
  it('handles empty or entirely flat indexes', () => {
    const scale = outlineScale({ maxHeightM: 0 }, 80, 4);
    expect(scale.pixelsPerMeter).toBe(0);
    expect(outlineHeight(0, scale)).toBe(4);
  });
  it.each([-1, NaN, Infinity])('rejects invalid heights %s', (value) => {
    expect(() => outlineScale({ maxHeightM: value }, 80, 4)).toThrow();
    expect(() => outlineScale({ maxHeightM: 4 }, value, 4)).toThrow();
    expect(() => outlineScale({ maxHeightM: 4 }, 80, value)).toThrow();
    expect(() => outlineHeight(value, { pixelsPerMeter: 1, floorPx: 4 })).toThrow();
  });
  it('rejects an invisible target and a floor above the target', () => {
    expect(() => outlineScale({ maxHeightM: 10 }, 0, 0)).toThrow();
    expect(() => outlineScale({ maxHeightM: 10 }, 10, 11)).toThrow();
  });
});
