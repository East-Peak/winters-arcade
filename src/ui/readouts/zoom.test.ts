import { describe, expect, it } from 'vitest';
import { AHEAD_ROOM, BEHIND_ROOM } from './bunch';
import {
  createZoom,
  EASE_S,
  fitRange,
  HEADROOM,
  RANGES,
  tickLabel,
  ticksFor,
  ZOOM_IN_AFTER_S,
  ZOOM_IN_FILL,
} from './zoom';

describe('fitRange', () => {
  it('has the five ranges, in seconds from you to the top of the lane', () => {
    expect(RANGES).toEqual([3, 8, 20, 60, 180]);
    expect(HEADROOM).toBe(1.15);
  });

  it('picks the smallest range that holds the farthest rider up the road with 15% to spare', () => {
    expect(fitRange([])).toBe(3);
    expect(fitRange([1.7])).toBe(3);
    expect(fitRange([2.6])).toBe(3); // 2.6 x 1.15 = 2.99
    expect(fitRange([2.7])).toBe(8);
    expect(fitRange([6.9])).toBe(8);
    expect(fitRange([7.0])).toBe(20);
    expect(fitRange([24])).toBe(60);
    expect(fitRange([52])).toBe(60);
    expect(fitRange([53])).toBe(180);
  });

  it('holds the riders behind on the smaller room under you: the lane is shorter below', () => {
    // 59 percent up, 35 below: behind you the same range holds 35/59 as many seconds.
    const behind = (r: number): number => (r * BEHIND_ROOM) / AHEAD_ROOM / HEADROOM;
    expect(fitRange([-(behind(3) - 0.01)])).toBe(3);
    expect(fitRange([-(behind(3) + 0.01)])).toBe(8);
    expect(fitRange([-(behind(20) - 0.01)])).toBe(20);
    expect(fitRange([-(behind(20) + 0.01)])).toBe(60);
  });

  it('uses the farthest rider on either side, ignores gaps that are not numbers', () => {
    expect(fitRange([1, -9, 2, Number.NaN])).toBe(20);
  });

  it('only pins beyond 180 s: nothing zooms out further', () => {
    expect(fitRange([500])).toBe(180);
    expect(fitRange([-500])).toBe(180);
  });
});

describe('ticksFor', () => {
  const ts = (r: number) => ticksFor(r).map((t) => t.t);
  it('follows the range, both sides, only where they fall on the lane', () => {
    expect(ts(3)).toEqual([-1, 1, 2]);
    expect(ts(8)).toEqual([-4, -2, 2, 4, 6]);
    expect(ts(20)).toEqual([-10, -5, 5, 10, 15]);
    expect(ts(60)).toEqual([-30, -15, 15, 30, 45]);
    expect(ts(180)).toEqual([-60, 60, 120]);
  });

  it('labels in seconds, then m:ss from a minute up', () => {
    expect(tickLabel(5)).toBe('5s');
    expect(tickLabel(-45)).toBe('45s');
    expect(tickLabel(60)).toBe('1:00');
    expect(tickLabel(-120)).toBe('2:00');
    expect(ticksFor(180).map((t) => t.label)).toEqual(['1:00', '1:00', '2:00']);
  });
});

describe('createZoom', () => {
  it('starts at the range that fits, without easing', () => {
    expect(createZoom().update(10, [1, 2])).toBe(3);
    expect(createZoom().update(10, [24])).toBe(60);
  });

  it('zooms out at once when a rider would leave the range, over 0.4 s', () => {
    const z = createZoom();
    z.update(0, [1]);
    expect(z.update(1, [4])).toBe(3); // the change starts here, no time has passed
    const mid = z.update(1 + EASE_S / 2, [4]);
    expect(mid).toBeGreaterThan(3);
    expect(mid).toBeLessThan(8);
    expect(z.update(1 + EASE_S, [4])).toBeCloseTo(8, 9);
    expect(z.target()).toBe(8);
  });

  it('zooms in only after everything has fitted the smaller range for 3 s of race time', () => {
    const z = createZoom();
    z.update(0, [6]);
    expect(z.target()).toBe(8);
    // Everything fits the 3 s range from t = 0.5 on; three race seconds later it zooms in.
    for (let t = 0.5; t < 0.5 + ZOOM_IN_AFTER_S; t += 0.5) z.update(t, [1]);
    expect(z.target()).toBe(8);
    z.update(0.5 + ZOOM_IN_AFTER_S, [1]);
    expect(z.target()).toBe(3);
    expect(z.update(0.5 + ZOOM_IN_AFTER_S + EASE_S, [1])).toBeCloseTo(3, 9);
  });

  it('starts the 3 s over when a rider comes back out of the smaller range', () => {
    const z = createZoom();
    z.update(0, [6]);
    z.update(1, [1]);
    z.update(2, [6]); // needs the 8 s range again
    for (let t = 2.5; t < 2.5 + ZOOM_IN_AFTER_S; t += 0.5) z.update(t, [1]);
    expect(z.target()).toBe(8);
    z.update(2.5 + ZOOM_IN_AFTER_S, [1]);
    expect(z.target()).toBe(3);
  });

  it('zooms in to the range that held the farthest rider seen during the wait', () => {
    const z = createZoom();
    z.update(0, [40]); // 60 s range
    z.update(1, [10]); // would fit 20
    z.update(2, [1]); // fits 3
    z.update(1 + ZOOM_IN_AFTER_S, [1]);
    expect(z.target()).toBe(20);
  });

  it('can zoom out again mid-ease without a jump', () => {
    const z = createZoom();
    z.update(0, [1]);
    z.update(1, [4]);
    const mid = z.update(1.2, [4]);
    const next = z.update(1.2, [30]);
    expect(next).toBeCloseTo(mid, 9);
    expect(z.target()).toBe(60);
  });

  it('is the same for the same frames, and starts over when the race clock goes back or on reset', () => {
    const run = (): number[] => {
      const z = createZoom();
      return [0, 1, 2, 3, 4, 5].map((t) => z.update(t, [t * 2]));
    };
    expect(run()).toEqual(run());
    const z = createZoom();
    z.update(10, [40]);
    expect(z.update(2, [1])).toBe(3);
    z.update(10, [40]);
    z.reset();
    expect(z.update(11, [1])).toBe(3);
  });

  it('does not flap when a gap hovers around the edge of a range', () => {
    // 8 s holds a gap up to 8 / HEADROOM = 6.96 s. This one wanders 6.8 to 7.1 s, slowly enough
    // to spend more than 3 s at a time under the edge.
    const z = createZoom();
    let changes = 0;
    let last = Number.NaN;
    for (let t = 0; t <= 60; t += 0.1) {
      const gap = 6.95 + 0.15 * Math.sin((2 * Math.PI * t) / 16);
      z.update(t, [gap]);
      if (z.target() !== last) {
        if (!Number.isNaN(last)) changes += 1;
        last = z.target();
      }
    }
    expect(changes).toBeLessThanOrEqual(1);
  });

  it('zooms in only when everything fits the smaller range with room to spare', () => {
    expect(ZOOM_IN_FILL).toBe(0.8);
    // 6 s needs 6.9 of the 8 s range: fits, but not with 20% spare, so it stays out on 20.
    const z = createZoom();
    z.update(0, [15]);
    expect(z.target()).toBe(20);
    for (let t = 1; t <= 10; t += 0.5) z.update(t, [6]);
    expect(z.target()).toBe(20);
    // 5 s needs 5.75 of 8, and 5.75 / 0.8 = 7.2 still fits: zooms in.
    for (let t = 11; t <= 20; t += 0.5) z.update(t, [5]);
    expect(z.target()).toBe(8);
  });
});
