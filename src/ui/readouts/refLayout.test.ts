import { expect, it } from 'vitest';
import { touchLayout } from '../../input/touchLayout';
import { refLayout } from './refLayout';

it.each([
  [1383, 868, false, 157, 248, 72],
  [320, 568, true, 116, 192, 56],
  [844, 300, true, 62, 192, 56],
] as const)(
  'fits %sx%s below the bar and clear of either hand controls',
  (w, h, touch, bar, width, height) => {
    const r = refLayout(w, touch, bar);
    expect(r).toEqual({ left: (w - width) / 2, top: bar + 6, width, height });
    expect(r.top + height).toBeLessThan(h);
    if (touch)
      for (const hand of ['left', 'right'] as const) {
        const controls = touchLayout(w, h, { top: 0, left: 0, right: 0, bottom: 0 }, hand);
        for (const c of [controls.steer, controls.push, controls.ease, controls.action]) {
          expect(
            r.left + width <= c.l || r.left >= c.r || r.top + height <= c.t || r.top >= c.b,
          ).toBe(true);
        }
      }
  },
);
