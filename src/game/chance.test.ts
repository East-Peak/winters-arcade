import { describe, expect, it } from 'vitest';
import { CALM } from '../sim';
import { NO_WILD } from '../track/wild';
import { drawAt, raceKey } from './chance';

describe('a stateless draw from the race and the tick', () => {
  it('is the same for the same inputs, whenever it is asked', () => {
    expect(drawAt(123, 7, 2)).toBe(drawAt(123, 7, 2));
  });

  it('is in [0, 1)', () => {
    for (let tick = 0; tick < 500; tick++) {
      const x = drawAt(99, tick, tick % 6);
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(1);
    }
  });

  it('changes with the race, the tick and the rider', () => {
    const base = drawAt(5, 10, 1);
    expect(drawAt(6, 10, 1)).not.toBe(base);
    expect(drawAt(5, 11, 1)).not.toBe(base);
    expect(drawAt(5, 10, 2)).not.toBe(base);
  });

  it('is spread evenly: a tenth of the draws land in each tenth, within a few points', () => {
    const bins = new Array<number>(10).fill(0);
    const n = 6000;
    for (let tick = 0; tick < n; tick++) {
      const bin = Math.floor(drawAt(42, tick, tick % 6) * 10);
      bins[bin] = (bins[bin] ?? 0) + 1;
    }
    for (const count of bins) expect(Math.abs(count / n - 0.1)).toBeLessThan(0.03);
  });
});

describe('the race key', () => {
  it('is made of what the title drew: the wind and the wild cards', () => {
    const a = raceKey(CALM, { surprise: 1800, musette: 'one' });
    expect(raceKey(CALM, { surprise: 1800, musette: 'one' })).toBe(a);
    expect(raceKey(CALM, { surprise: 1801, musette: 'one' })).not.toBe(a);
    expect(raceKey({ from: 225, speed: 4 }, { surprise: 1800, musette: 'one' })).not.toBe(a);
    expect(Number.isInteger(raceKey(CALM, NO_WILD))).toBe(true);
  });
});
