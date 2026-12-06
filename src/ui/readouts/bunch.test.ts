import { describe, expect, it } from 'vitest';
import type { RaceGroup, SituationRider } from '../../game/situation';
import {
  AHEAD_ROOM,
  BEHIND_ROOM,
  EDGE,
  gapToY,
  layoutRadar,
  YOU_Y,
  type RadarLayout,
} from './bunch';

/** The range the layout tests run at, and what one second is worth on it. */
const RANGE = 20;
const PCT_PER_S = AHEAD_ROOM / RANGE;
const gy = (t: number): number => gapToY(t, RANGE);

const rider = (kit: number, over: Partial<SituationRider> = {}): SituationRider => ({
  kit,
  isPlayer: kit === 0,
  effort: 'cruising',
  windUp: false,
  ...over,
});
const group = (kits: number[], gap: number, over: Partial<RaceGroup> = {}): RaceGroup => ({
  riders: kits.map((k) => rider(k)),
  size: kits.length,
  hasPlayer: kits.includes(0),
  gap,
  ...over,
});

describe('gapToY: a ruler of seconds at any range', () => {
  it('puts the player at 62% down, ahead toward the top and behind toward the bottom', () => {
    for (const range of [3, 20, 180]) {
      expect(gapToY(0, range)).toBe(YOU_Y);
      expect(gapToY(range / 10, range)).toBeLessThan(YOU_Y);
      expect(gapToY(-range / 10, range)).toBeGreaterThan(YOU_Y);
    }
    expect(YOU_Y).toBe(62);
  });

  it('is linear: equal seconds are equal distance, ahead or behind', () => {
    const range = 20;
    const per = AHEAD_ROOM / range;
    for (const t of [0.5, 1, 3, 7, 10]) {
      expect(YOU_Y - gapToY(t, range)).toBeCloseTo(t * per, 9);
      expect(gapToY(-t, range) - YOU_Y).toBeCloseTo(t * per, 9);
    }
    expect(gapToY(8, range) - gapToY(12, range)).toBeCloseTo(4 * per, 9);
    expect(gapToY(1, range) - gapToY(2, range)).toBeCloseTo(
      gapToY(9, range) - gapToY(10, range),
      9,
    );
  });

  it('puts the range at the top of the lane, and the same scale below you reaches 35/59 as far', () => {
    for (const range of [3, 8, 20, 60, 180]) {
      expect(gapToY(range, range)).toBeCloseTo(EDGE, 9);
      expect(gapToY(-(range * BEHIND_ROOM) / AHEAD_ROOM, range)).toBeCloseTo(100 - EDGE, 9);
    }
  });

  it('pins a gap beyond the range to the lane end, and tolerates a non-number', () => {
    expect(gapToY(60, 20)).toBeCloseTo(EDGE, 9);
    expect(gapToY(1e6, 20)).toBeCloseTo(EDGE, 9);
    expect(gapToY(-60, 20)).toBeCloseTo(100 - EDGE, 9);
    expect(gapToY(NaN, 20)).toBe(YOU_Y);
  });

  it('zooms: the same gap sits further from you at a smaller range', () => {
    expect(YOU_Y - gapToY(2, 3)).toBeGreaterThan(YOU_Y - gapToY(2, 8));
    expect(YOU_Y - gapToY(2, 8)).toBeGreaterThan(YOU_Y - gapToY(2, 20));
  });
});

/** A lane `height` px tall with a `pitch` px dot pitch, as the options the layout takes. */
const lane = (height: number, pitch: number) => ({
  height,
  pitch: (pitch / height) * 100,
  motoBox: (9 / height) * 100,
  range: RANGE,
});
const DESK = lane(520, 12);
const LAND = lane(217, 11);
const yOf = (l: RadarLayout, kit: number): number => l.dots.find((x) => x.kit === kit)!.y;
const at = (kit: number, gap: number, metres = gap * 15) => ({ kit, gap, s: 1000 + metres });

describe('layoutRadar: every dot at its true gap', () => {
  it('fixes your dot at YOU_Y', () => {
    const l = layoutRadar([group([3, 0, 4], 0)], DESK);
    expect(l.dots.find((d) => d.isPlayer)!.y).toBe(YOU_Y);
  });

  it('draws a group 7.6 s up the road at 7.6 s on the ruler', () => {
    const l = layoutRadar([group([1], 7.6), group([0], 0)], DESK);
    expect(yOf(l, 1)).toBeCloseTo(gy(7.6), 9);
  });

  it('moves a closing group by exactly the seconds it closed, 7.6 s to 2.8 s', () => {
    let last = layoutRadar([group([1], 7.6), group([0], 0)], DESK);
    for (let gap = 7.4; gap >= 2.8 - 1e-9; gap -= 0.2) {
      const l = layoutRadar([group([1], gap), group([0], 0)], DESK);
      expect(yOf(l, 1) - yOf(last, 1)).toBeCloseTo(0.2 * PCT_PER_S, 9);
      last = l;
    }
  });

  it('puts each rider of a group at their own gap, and the group anchor at its nearest', () => {
    const riders = [at(1, 5.8), at(2, 5.4), at(5, 5), at(0, 0), at(3, -3), at(4, -3.5)];
    const groups = [group([1, 2, 5], 5), group([0], 0), group([3, 4], -3)];
    const l = layoutRadar(groups, { ...DESK, riders });
    for (const r of riders) expect(yOf(l, r.kit)).toBeCloseTo(gy(r.gap), 9);
    expect(l.groups[0]!.y).toBeCloseTo(gy(5), 9);
    expect(l.groups[2]!.y).toBeCloseTo(gy(-3), 9);
  });

  it('puts every rider of a group at the group gap when their own gaps are not known', () => {
    const l = layoutRadar([group([1, 2], 4), group([0], 0)], DESK);
    expect(yOf(l, 1)).toBeCloseTo(gy(4), 9);
    expect(yOf(l, 2)).toBeCloseTo(gy(4), 9);
  });

  it('does not push groups apart: two groups 0.3 s apart sit 0.3 s apart and may overlap', () => {
    const l = layoutRadar([group([1], 5.3), group([3], 5), group([0], 0)], LAND);
    expect(yOf(l, 3)).toBeCloseTo(gy(5), 9);
    expect(yOf(l, 1)).toBeCloseTo(gy(5.3), 9);
    expect(yOf(l, 3) - yOf(l, 1)).toBeCloseTo(0.3 * PCT_PER_S, 9);
  });

  it('keeps the true distances across a sweep of gaps', () => {
    for (const ln of [DESK, LAND]) {
      for (let a = 1.2; a < 9; a += 0.7) {
        const l = layoutRadar(
          [group([1], a + 1), group([3], a), group([0, 5], 0), group([4], -a)],
          ln,
        );
        expect(yOf(l, 1)).toBeCloseTo(gy(a + 1), 9);
        expect(yOf(l, 3)).toBeCloseTo(gy(a), 9);
        expect(yOf(l, 4)).toBeCloseTo(gy(-a), 9);
      }
    }
  });

  it('pins a group far beyond the range to the top end, above the 15 s mark', () => {
    const l = layoutRadar([group([1], 60), group([0], 0)], DESK);
    expect(yOf(l, 1)).toBeLessThan(gy(15));
    expect(yOf(l, 1)).toBeCloseTo(EDGE, 9);
  });

  it('pins a group with no real gap to the end of the lane on its side of the road', () => {
    const l = layoutRadar([group([1], 6), group([2], NaN), group([0], 0), group([3], NaN)], LAND);
    for (const d of l.dots) expect(Number.isFinite(d.y)).toBe(true);
    expect(yOf(l, 2)).toBeCloseTo(EDGE, 9);
    expect(yOf(l, 3)).toBeCloseTo(100 - EDGE, 9);
  });

  it('carries effort flags onto the dots, and survives having no player group', () => {
    const g: RaceGroup = {
      riders: [rider(1, { effort: 'rivet' }), rider(0), rider(2, { windUp: true })],
      size: 3,
      hasPlayer: true,
      gap: 0,
    };
    const d = new Map(layoutRadar([g], DESK).dots.map((x) => [x.kit, x]));
    expect(d.get(1)!.rivet).toBe(true);
    expect(d.get(2)!.windUp).toBe(true);
    expect(d.get(0)!.rivet).toBe(false);
    expect(layoutRadar([group([1], 3)], DESK).dots).toEqual([]);
  });
});

describe('layoutRadar: your own group at real gaps', () => {
  it('draws a chaser 0.9 s back at 0.9 s on the ruler', () => {
    const riders = [at(0, 0), at(1, -0.9), at(2, -2.2)];
    const l = layoutRadar([group([0, 1], 0), group([2], -2.2)], { ...DESK, riders });
    expect(yOf(l, 1)).toBeCloseTo(gy(-0.9), 9);
    expect(yOf(l, 2)).toBeCloseTo(gy(-2.2), 9);
  });

  it('draws a rider on your wheel against your dot, as touching as the truth is', () => {
    const riders = [at(0, 0), at(1, -0.1)];
    const l = layoutRadar([group([0, 1], 0)], { ...DESK, riders });
    expect(Math.abs(yOf(l, 1) - YOU_Y)).toBeCloseTo(0.1 * PCT_PER_S, 9);
    expect(Math.abs(yOf(l, 1) - YOU_Y)).toBeLessThan(DESK.pitch / 2);
  });

  it('draws a wheel you are sitting on above you, by its true gap', () => {
    const riders = [at(1, 0.3), at(0, 0)];
    const l = layoutRadar([group([1, 0], 0)], { ...DESK, riders });
    expect(YOU_Y - yOf(l, 1)).toBeCloseTo(0.3 * PCT_PER_S, 9);
  });

  it('puts a rider with no known gap on your dot', () => {
    const l = layoutRadar([group([0, 1], 0)], DESK);
    expect(yOf(l, 1)).toBe(YOU_Y);
  });

  it('puts the next group where its gap says, even when your own group is stretched', () => {
    const riders = [at(0, 0), at(1, -0.9), at(2, -2.2)];
    const l = layoutRadar([group([0, 1], 0), group([2], -2.2)], { ...DESK, riders });
    expect(yOf(l, 2) - yOf(l, 1)).toBeCloseTo(1.3 * PCT_PER_S, 9);
  });
});

describe('layoutRadar: zoomed in on a bunch', () => {
  it('separates riders 0.2 s apart by about a dot at the 3 s range', () => {
    const kits = [1, 2, 0, 3, 4];
    const riders = kits.map((k, i) => at(k, (2 - i) * 0.2));
    const l = layoutRadar([group(kits, 0)], { ...DESK, range: 3, riders });
    const ys = kits.map((k) => yOf(l, k));
    for (let i = 1; i < ys.length; i++) {
      const apart = ((ys[i]! - ys[i - 1]!) / 100) * DESK.height;
      expect(apart).toBeGreaterThanOrEqual(10 - 1e-6); // one dot is about 10 px
    }
    expect(ys[2]).toBe(YOU_Y);
  });

  it('draws the same bunch tighter at a wider range, still at true gaps', () => {
    const riders = [at(1, 0.4), at(0, 0)];
    const near = layoutRadar([group([1, 0], 0)], { ...DESK, range: 3, riders });
    const wide = layoutRadar([group([1, 0], 0)], { ...DESK, range: 60, riders });
    expect(YOU_Y - yOf(near, 1)).toBeCloseTo(0.4 * (AHEAD_ROOM / 3), 9);
    expect(YOU_Y - yOf(wide, 1)).toBeCloseTo(0.4 * (AHEAD_ROOM / 60), 9);
  });

  it('keeps two groups pinned at the same end as two groups, both at the lane end', () => {
    const l = layoutRadar([group([1], 400), group([2, 3], 300), group([0], 0)], {
      ...DESK,
      range: 180,
    });
    expect(yOf(l, 1)).toBeCloseTo(EDGE, 9);
    expect(yOf(l, 2)).toBeCloseTo(EDGE, 9);
    expect(l.groups[0]!.y).toBeCloseTo(EDGE, 9);
    expect(l.groups[1]!.y).toBeCloseTo(EDGE, 9);
  });
});

describe('layoutRadar: the ref', () => {
  it('draws the ref at its own true gap, whatever dots are near', () => {
    for (const gap of [-8, -3, 0, 0.5, 2, 4, 12]) {
      const l = layoutRadar([group([1], 4), group([0], 0)], {
        ...DESK,
        motoGap: gap,
        riders: [at(1, 4), at(0, 0)],
      });
      expect(l.motoY).toBeCloseTo(gy(gap), 9);
    }
  });

  it('keeps the ref on the right side of every dot across a sweep', () => {
    const riders = [at(1, 6), at(2, 5.6), at(0, 0), at(3, 0.5), at(4, -4)];
    const groups = [group([1, 2], 5.6), group([3, 0], 0), group([4], -4)];
    for (let m = -8; m <= 9; m += 0.25) {
      const l = layoutRadar(groups, { ...LAND, motoGap: m, riders });
      for (const r of riders) {
        const y = yOf(l, r.kit);
        if (m > r.gap + 1e-9) expect(l.motoY).toBeLessThanOrEqual(y + 1e-9);
        if (m < r.gap - 1e-9) expect(l.motoY).toBeGreaterThanOrEqual(y - 1e-9);
      }
    }
  });

  it('keeps its box inside the lane when far away, behind or ahead', () => {
    const groups = [group([0], 0), group([1], -3)];
    const far = layoutRadar(groups, { ...DESK, motoGap: 1e6 });
    expect(far.motoY).toBeGreaterThanOrEqual(DESK.motoBox / 2);
    const behind = layoutRadar(groups, { ...LAND, motoGap: -1e6 });
    expect(behind.motoY).toBeLessThanOrEqual(100 - LAND.motoBox / 2);
  });
});

describe('layoutRadar: what the ladder labels need', () => {
  it('marks a rival alone in their group as lone, and nobody else', () => {
    const l = layoutRadar([group([1], 3), group([0, 2], 0), group([3, 4], -4)], DESK);
    const lone = (kit: number): boolean => l.dots.find((d) => d.kit === kit)!.lone;
    expect(lone(1)).toBe(true);
    expect([0, 2, 3, 4].map(lone)).toEqual([false, false, false, false]);
    expect(layoutRadar([group([0], 0)], DESK).dots[0]!.lone).toBe(false);
  });

  it('gives each group the length of its dots on the lane, in pitches', () => {
    const riders = [at(1, 3), at(2, 4), at(0, 0), at(3, -4), at(4, -4.5)];
    const l = layoutRadar([group([1, 2], 3), group([0], 0), group([3, 4], -4)], {
      ...DESK,
      riders,
    });
    expect(l.groups[0]!.span).toBeCloseTo((1 * PCT_PER_S) / DESK.pitch, 9);
    expect(l.groups[1]!.span).toBe(0);
    expect(l.groups[2]!.span).toBeCloseTo((0.5 * PCT_PER_S) / DESK.pitch, 9);
  });

  it('centres a group on the middle of its dots, anchored on its nearest rider', () => {
    const riders = [at(1, 3), at(2, 4), at(0, 0)];
    const l = layoutRadar([group([2, 1], 3), group([0], 0)], { ...DESK, riders });
    const g = l.groups[0]!;
    expect(g.y).toBeCloseTo(gy(3), 9);
    // the far rider is up the lane (smaller y), so the centre is above the anchor
    expect(g.y + g.k * DESK.pitch).toBeCloseTo((gy(3) + gy(4)) / 2, 9);
  });

  it('puts a pill round a foreign group of two or more, and round yours only if all are on your wheel', () => {
    const near = [at(0, 0, 0), at(1, 0.05, 1)];
    const tucked = layoutRadar([group([1, 0], 0)], { ...DESK, riders: near });
    expect(tucked.groups[0]!.pill).toBe(true);
    const spread = layoutRadar([group([1, 0], 0)], {
      ...DESK,
      riders: [near[0]!, at(1, 0.9, 18)],
    });
    expect(spread.groups[0]!.pill).toBe(false);
    const apart = layoutRadar([group([2, 3], 3), group([0], 0), group([4], -3)], DESK);
    expect(apart.groups.map((g) => g.pill)).toEqual([true, false, false]);
  });
});
