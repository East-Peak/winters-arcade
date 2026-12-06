import { describe, expect, it } from 'vitest';
import { flatRoadDown, PORTRAIT_RIG } from '../render/camera';
import {
  HINT_ROOM,
  STEER_INSET,
  regionAt,
  touchLayout,
  type Rect,
  type Region,
  type TouchLayout,
} from './touchLayout';

const NONE = { top: 0, right: 0, bottom: 0, left: 0 };
const REGIONS: Region[] = ['steer', 'push', 'ease', 'action'];
const overlap = (a: Rect, b: Rect) =>
  Math.min(a.r, b.r) > Math.max(a.l, b.l) && Math.min(a.b, b.b) > Math.max(a.t, b.t);
const inside = (a: Rect, b: Rect) => a.l >= b.l && a.r <= b.r && a.t >= b.t && a.b <= b.b;

/** Phones the checks run on, with the safe areas they emulate. */
const PHONES: Array<[string, number, number, typeof NONE]> = [
  ['iPhone 13 portrait, bars', 390, 664, { top: 47, right: 0, bottom: 34, left: 0 }],
  ['iPhone 13 portrait, full', 390, 844, { top: 47, right: 0, bottom: 34, left: 0 }],
  ['iPhone SE', 320, 568, NONE],
  ['Pixel 7', 412, 839, NONE],
  ['iPhone 13 landscape', 750, 342, { top: 0, right: 47, bottom: 21, left: 47 }],
  ['landscape, Safari bars', 844, 300, { top: 0, right: 47, bottom: 21, left: 47 }],
  ['landscape, full', 844, 390, { top: 0, right: 47, bottom: 21, left: 47 }],
];

describe('the control-safe rectangle', () => {
  it('keeps 16 px (or the inset + 8) at the sides, 16 (or inset + 12) at the bottom, 10 (or the inset) at the top', () => {
    expect(touchLayout(400, 800, NONE).safe).toEqual({ l: 16, t: 10, r: 384, b: 784 });
    expect(touchLayout(844, 390, { top: 0, right: 47, bottom: 21, left: 47 }).safe).toEqual({
      l: 55,
      t: 10,
      r: 789,
      b: 357,
    });
    expect(touchLayout(390, 844, { top: 47, right: 0, bottom: 34, left: 0 }).safe).toEqual({
      l: 16,
      t: 47,
      r: 374,
      b: 798,
    });
  });
});

describe('portrait: steering bottom left; EASE, PUSH, then BOOST up the right column', () => {
  const g = touchLayout(400, 800, NONE);
  const { l, t } = g.safe;
  const W = 368;
  const H = 774;
  it('is portrait', () => expect(g.landscape).toBe(false));
  it('starts steering 40 px in from the edge, to .46W, from .70H to the bottom', () => {
    expect(g.steer).toEqual({ l: l + 40, r: l + 0.46 * W, t: t + 0.7 * H, b: 784 });
  });
  it('stacks EASE (clamp 48..56 of .08H), a 12 px gap, PUSH (88..112 of .14H), a gap, BOOST (80..92 of .12H)', () => {
    const e = 56;
    const p = 0.14 * H;
    const b = 92;
    const col = { l: l + 0.6 * W, r: 384 };
    expect(g.ease).toEqual({ ...col, t: 784 - e, b: 784 });
    expect(g.push).toEqual({ ...col, t: 784 - e - 12 - p, b: 784 - e - 12 });
    expect(g.action).toEqual({ ...col, t: 784 - e - 24 - p - b, b: 784 - e - 24 - p });
  });
  it('clamps the heights on a short screen', () => {
    const s = touchLayout(320, 568, NONE);
    expect(s.ease.b - s.ease.t).toBe(48);
    expect(s.push.b - s.push.t).toBe(88);
    expect(s.action.b - s.action.t).toBe(80);
  });
});

describe('landscape: steering bottom left; PUSH and BOOST at the right edge, EASE beside PUSH', () => {
  const g = touchLayout(844, 390, { top: 0, right: 47, bottom: 21, left: 47 });
  const { l, t, r, b } = g.safe;
  const W = r - l;
  const H = b - t;
  it('is landscape', () => expect(g.landscape).toBe(true));
  it('starts steering 40 px in, to .34W, from .56H down', () => {
    expect(g.steer).toEqual({ l: l + 40, r: l + 0.34 * W, t: t + 0.56 * H, b });
  });
  it('puts PUSH (72..96 of .30H) at the bottom of .84W..W, BOOST (64..80 of .27H) 12 px above', () => {
    const p = 96;
    const bb = 80;
    expect(g.push).toEqual({ l: l + 0.84 * W, r, t: b - p, b });
    expect(g.action).toEqual({ l: l + 0.84 * W, r, t: b - p - 12 - bb, b: b - p - 12 });
  });
  it('puts EASE at .70W..(.84W - 12), 56 px tall at the bottom', () => {
    expect(g.ease).toEqual({ l: l + 0.7 * W, r: l + 0.84 * W - 12, t: b - 56, b });
  });
});

describe('every phone', () => {
  it.each(PHONES)(
    '%s: four regions inside the safe rectangle, none overlapping',
    (_, w, h, ins) => {
      const g = touchLayout(w, h, ins);
      for (const k of REGIONS) expect(inside(g[k], g.safe), k).toBe(true);
      for (let i = 0; i < REGIONS.length; i++)
        for (let j = i + 1; j < REGIONS.length; j++)
          expect(overlap(g[REGIONS[i]!], g[REGIONS[j]!]), `${REGIONS[i]}/${REGIONS[j]}`).toBe(
            false,
          );
    },
  );
  it.each(PHONES)('%s: every region is a real target (44 px or more each way)', (_, w, h, ins) => {
    const g = touchLayout(w, h, ins);
    for (const k of REGIONS) {
      expect(g[k].r - g[k].l, k).toBeGreaterThanOrEqual(44);
      expect(g[k].b - g[k].t, k).toBeGreaterThanOrEqual(44);
    }
  });
  it.each(PHONES)(
    '%s: full lock both ways is reachable from every steering start',
    (_, w, h, ins) => {
      for (const hand of ['right', 'left'] as const) {
        const g = touchLayout(w, h, ins, hand);
        expect(g.steer.l - STEER_INSET).toBeGreaterThanOrEqual(0);
        expect(g.steer.r + STEER_INSET).toBeLessThanOrEqual(w);
      }
    },
  );
  it.each(PHONES)('%s: the drawn rings fit their regions with 8 px to spare', (_, w, h, ins) => {
    const g = touchLayout(w, h, ins);
    const fits = (d: number, k: Region) =>
      d + 16 <= g[k].r - g[k].l + 1e-9 && d + 16 <= g[k].b - g[k].t + 1e-9;
    expect(g.rings.push).toBeLessThanOrEqual(96);
    expect(g.rings.action).toBeLessThanOrEqual(80);
    expect(fits(g.rings.push, 'push')).toBe(true);
    expect(fits(g.rings.action, 'action')).toBe(true);
  });
});

describe('regionAt: the rectangles are the truth', () => {
  const cases: Array<[string, TouchLayout]> = [
    ['portrait', touchLayout(400, 800, NONE)],
    ['landscape', touchLayout(844, 390, { top: 0, right: 47, bottom: 21, left: 47 })],
    ['portrait mirrored', touchLayout(400, 800, NONE, 'left')],
  ];
  it.each(cases)('%s: inside each region is that region, its centre and its corners', (_, g) => {
    for (const k of REGIONS) {
      const R = g[k];
      expect(regionAt(g, (R.l + R.r) / 2, (R.t + R.b) / 2)).toBe(k);
      expect(regionAt(g, R.l, R.t)).toBe(k);
      expect(regionAt(g, R.r - 0.5, R.b - 0.5)).toBe(k);
    }
  });
  it.each(cases)('%s: just outside each edge is not that region', (_, g) => {
    for (const k of REGIONS) {
      const R = g[k];
      const my = (R.t + R.b) / 2;
      const mx = (R.l + R.r) / 2;
      expect(regionAt(g, R.l - 0.5, my)).not.toBe(k);
      expect(regionAt(g, R.r, my)).not.toBe(k);
      expect(regionAt(g, mx, R.t - 0.5)).not.toBe(k);
      expect(regionAt(g, mx, R.b)).not.toBe(k);
    }
  });
  it('the 12 px gaps between EASE, PUSH and BOOST are dead', () => {
    const g = touchLayout(400, 800, NONE);
    const x = (g.push.l + g.push.r) / 2;
    expect(regionAt(g, x, g.ease.t - 6)).toBeNull();
    expect(regionAt(g, x, g.push.t - 6)).toBeNull();
    expect(g.ease.t - g.push.b).toBe(12);
    expect(g.push.t - g.action.b).toBe(12);
  });
  it('the edge strip left of the steering start, the middle and the top are dead', () => {
    const g = touchLayout(400, 800, NONE);
    expect(regionAt(g, 20, 700)).toBeNull();
    expect(regionAt(g, 210, 700)).toBeNull();
    expect(regionAt(g, 200, 200)).toBeNull();
  });
});

describe('mirrored (?hand=left)', () => {
  it.each(PHONES)('%s: the same regions reflected across the safe rectangle', (_, w, h, ins) => {
    const a = touchLayout(w, h, ins);
    const m = touchLayout(w, h, ins, 'left');
    expect(m.safe).toEqual(a.safe);
    const flip = (R: Rect): Rect => ({
      l: a.safe.l + a.safe.r - R.r,
      r: a.safe.l + a.safe.r - R.l,
      t: R.t,
      b: R.b,
    });
    for (const k of REGIONS) {
      expect(m[k].l, k).toBeCloseTo(flip(a[k]).l, 9);
      expect(m[k].r, k).toBeCloseTo(flip(a[k]).r, 9);
      expect(m[k].t).toBe(a[k].t);
    }
    expect(m.rings).toEqual(a.rings);
  });
});

describe('the start instruction has its own place', () => {
  const portrait = [
    ...PHONES.filter(([, w, h]) => w < h),
    ['iPhone SE (2nd)', 375, 667, { top: 20, right: 0, bottom: 0, left: 0 }] as (typeof PHONES)[0],
  ];
  const hands = ['right', 'left'] as const;
  /** The top of the player's helmet, 2 m up to be safe, as the portrait camera draws it: px down the stage. */
  const helmet = (height: number): number => flatRoadDown(PORTRAIT_RIG, 0, 2) * height;

  it.each(portrait)(
    '%s: above the rider, so it never hides the player on the start line',
    (_, w, h, insets) => {
      for (const hand of hands) {
        const g = touchLayout(w, h, insets, hand);
        expect(g.hint.b - g.hint.t).toBe(HINT_ROOM);
        expect(g.hint.b).toBeLessThanOrEqual(helmet(h) - 12);
      }
    },
  );

  it.each(portrait)('%s: off every control, 12 px clear above BOOST', (_, w, h, insets) => {
    for (const hand of hands) {
      const g = touchLayout(w, h, insets, hand);
      for (const k of REGIONS) expect(overlap(g.hint, g[k])).toBe(false);
      expect(g.hint.b).toBeLessThanOrEqual(g.action.t - 12);
    }
  });

  it.each(portrait)(
    '%s: under the top bar, left of the race rail, wide enough for three lines',
    (_, w, h, insets) => {
      for (const hand of hands) {
        const g = touchLayout(w, h, insets, hand);
        // The top bar ends 112 px under the safe top; the rail is 76 px wide at the right edge (style.css).
        expect(g.hint.t).toBeGreaterThanOrEqual(g.safe.t + 112);
        expect(g.hint.l).toBe(g.safe.l);
        expect(g.hint.r).toBeLessThanOrEqual(w - Math.max(10, insets.right) - 76 - 6);
        expect(g.hint.r - g.hint.l).toBeGreaterThanOrEqual(200);
      }
    },
  );

  it('on a tall phone starts under the banners and the climb card', () => {
    // 112 px of top bar, a 24 px chip row, 72 px of banners and a 50 px card under the safe top.
    const g = touchLayout(390, 844, { top: 47, right: 0, bottom: 34, left: 0 });
    expect(g.hint.t).toBe(47 + 112 + 24 + 72 + 50);
  });
});

describe('the start instruction in landscape stands off the road', () => {
  const landscape = PHONES.filter(([, w, h]) => w > h);
  const hands = ['right', 'left'] as const;
  /** The race rail in landscape (readouts.css): 64 px wide over EASE, from under the top bar to 12 px above it. */
  const rail = (g: TouchLayout, hand: 'right' | 'left'): Rect => {
    const left = hand === 'left' ? g.ease.l : g.ease.r - 64;
    return { l: left, r: left + 64, t: g.safe.t + 58, b: g.ease.t - 12 };
  };

  it.each(landscape)(
    '%s: beside the road on the steering side, never over the middle third',
    (_, w, h, insets) => {
      for (const hand of hands) {
        const g = touchLayout(w, h, insets, hand);
        const steeringLeft = g.steer.l < w / 2;
        if (steeringLeft) expect(g.hint.r).toBeLessThanOrEqual(w / 3);
        else expect(g.hint.l).toBeGreaterThanOrEqual((2 * w) / 3);
        expect(g.hint.r - g.hint.l).toBeGreaterThanOrEqual(200);
        // Inside the screen's safe sides, where the top bar's own ends are (style.css).
        expect(g.hint.l).toBeGreaterThanOrEqual(Math.max(12, insets.left));
        expect(g.hint.r).toBeLessThanOrEqual(w - Math.max(16, insets.right));
      }
    },
  );

  it.each(landscape)(
    '%s: above the steering region, under the top bar, off every control and the rail',
    (_, w, h, insets) => {
      for (const hand of hands) {
        const g = touchLayout(w, h, insets, hand);
        for (const k of REGIONS) expect(overlap(g.hint, g[k])).toBe(false);
        expect(overlap(g.hint, rail(g, hand))).toBe(false);
        expect(g.hint.b).toBe(g.steer.t - 12);
        // The top bar is one 52 px row under the safe top.
        expect(g.hint.t).toBeGreaterThanOrEqual(g.safe.t + 52);
        // Three lines of the instruction and its box are 77 px: the shortest screen still holds them.
        expect(g.hint.b - g.hint.t).toBeGreaterThanOrEqual(77);
        expect(g.hint.b - g.hint.t).toBeLessThanOrEqual(HINT_ROOM);
      }
    },
  );
});
