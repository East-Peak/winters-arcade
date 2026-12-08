import { Color } from 'three';
import { describe, expect, it } from 'vitest';
import { PALETTE } from './palette';
import { skyDome } from './skyDome';

describe('the sky dome', () => {
  const dome = skyDome();
  const position = dome.geometry.getAttribute('position');
  const color = dome.geometry.getAttribute('color');

  it('is the sky above the horizon only: below it there is only the horizon color, which is what the scene is cleared to', () => {
    let lowest = Infinity;
    for (let i = 0; i < position.count; i++) lowest = Math.min(lowest, position.getY(i));
    expect(lowest).toBeGreaterThanOrEqual(-1e-6);
  });

  it('meets the horizon in the horizon color all the way round', () => {
    const horizon = new Color(PALETTE.skyHorizon);
    let rim = 0;
    for (let i = 0; i < position.count; i++) {
      if (Math.abs(position.getY(i)) > 1e-6) continue;
      rim++;
      expect(color.getX(i)).toBeCloseTo(horizon.r, 6);
      expect(color.getY(i)).toBeCloseTo(horizon.g, 6);
      expect(color.getZ(i)).toBeCloseTo(horizon.b, 6);
    }
    expect(rim).toBeGreaterThan(8);
  });
});
