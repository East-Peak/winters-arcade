import { describe, expect, it } from 'vitest';
import type { NeighbourGap, RaceGroup, Situation, SituationRider } from '../../game/situation';
import {
  CLEAR,
  chaseLines,
  chipView,
  EDGE,
  gapOffset,
  gapToY,
  layoutRadar,
  placeChip,
  stateKey,
  stateView,
  YOU_Y,
  type RadarLayout,
} from './bunch';
import { TUNING } from '../../sim';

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

describe('gapOffset', () => {
  it('is 0 at 0, monotonic, never reaches the half-length', () => {
    expect(gapOffset(0, 60)).toBe(0);
    let last = 0;
    for (const t of [0.5, 1, 2, 5, 10, 30]) {
      const v = gapOffset(t, 60);
      expect(v).toBeGreaterThan(last);
      expect(v).toBeLessThanOrEqual(60);
      last = v;
    }
  });
  it('has the same shape either side and tolerates non-finite input', () => {
    expect(gapOffset(-3, 40)).toBeCloseTo(-gapOffset(3, 40), 9);
    expect(gapOffset(2.5, 100)).toBeCloseTo(100 * (1 - Math.exp(-1)), 9);
    expect(gapOffset(NaN, 40)).toBe(0);
  });
});

describe('gapToY', () => {
  it('puts the player at 62% down, ahead toward the top and behind toward the bottom', () => {
    expect(gapToY(0)).toBe(YOU_Y);
    expect(YOU_Y).toBe(62);
    expect(gapToY(2)).toBeLessThan(YOU_Y);
    expect(gapToY(-2)).toBeGreaterThan(YOU_Y);
  });
  it('is monotonic: the further ahead, the higher', () => {
    let last = gapToY(-30);
    for (const t of [-10, -5, -1, 0, 1, 5, 10, 30]) {
      expect(gapToY(t)).toBeLessThan(last);
      last = gapToY(t);
    }
  });
  it('stays inside the lane, with more room ahead than behind', () => {
    expect(gapToY(1e6)).toBeGreaterThanOrEqual(EDGE - 1e-9);
    expect(gapToY(-1e6)).toBeLessThanOrEqual(100 - EDGE + 1e-9);
    expect(YOU_Y - gapToY(5)).toBeGreaterThan(gapToY(-5) - YOU_Y);
  });
});

/** A lane `height` px tall with a `pitch` px dot pitch, as the options the layout takes. */
const lane = (height: number, pitch: number, zz: number, dot: number, you: number) => ({
  height,
  pitchPx: pitch,
  zz,
  dot,
  you,
  pitch: (pitch / height) * 100,
  chipH: (18 / height) * 100,
  motoBox: (9 / height) * 100,
  tickH: (12 / height) * 100,
  countH: (12 / height) * 100,
});
const DESK = lane(520, 12, 11, 10, 14);
const LAND = lane(217, 11, 10, 9, 12);
const yOf = (l: RadarLayout, kit: number, pitch: number): number => {
  const d = l.dots.find((x) => x.kit === kit)!;
  return d.y + d.k * pitch;
};

describe('layoutRadar: true positions', () => {
  it('anchors your group on the fixed YOU dot with riders ahead above, zig-zag from three up', () => {
    const l = layoutRadar([group([3, 0, 4], 0)], DESK);
    const d = new Map(l.dots.map((x) => [x.kit, x]));
    expect(d.get(0)).toMatchObject({ y: YOU_Y, k: 0, c: 0, isPlayer: true });
    expect(d.get(3)!.k).toBe(-0.5);
    expect(d.get(4)!.k).toBe(0.5);
    expect(Math.abs(d.get(3)!.c)).toBe(1);
    expect(d.get(3)!.c).toBe(d.get(4)!.c); // first neighbour each way shares a side
  });

  it('stacks a pair straight, one pitch apart', () => {
    const l = layoutRadar([group([1, 0], 0)], DESK);
    const d = new Map(l.dots.map((x) => [x.kit, x]));
    expect(d.get(1)).toMatchObject({ k: -1, c: 0 });
  });

  it('draws a group 7.6 s up the road at its true place', () => {
    const l = layoutRadar([group([1], 7.6), group([0], 0)], DESK);
    expect(Math.abs(yOf(l, 1, DESK.pitch) - gapToY(7.6))).toBeLessThan(1);
  });

  it('moves a closing group monotonically toward you at every step, 7.6 s to 2.8 s', () => {
    let last = -Infinity;
    for (let gap = 7.6; gap >= 2.8 - 1e-9; gap -= 0.2) {
      const l = layoutRadar([group([1, 2, 3, 4], gap), group([0, 5], 0)], DESK);
      const y = yOf(l, 4, DESK.pitch); // the rear (nearest) rider of the group ahead
      expect(y).toBeGreaterThan(last);
      last = y;
    }
  });

  it('lays a group ahead out from its rear rider up, and one behind from its front rider down', () => {
    const l = layoutRadar([group([1, 2, 5], 4), group([0], 0), group([3, 4], -3)], DESK);
    const d = new Map(l.dots.map((x) => [x.kit, x]));
    expect(d.get(5)!.k + 0).toBe(0);
    expect(d.get(2)!.k).toBe(-0.5);
    expect(d.get(1)!.k).toBe(-1);
    expect(Math.abs(d.get(5)!.c)).toBe(0.5);
    expect(d.get(2)!.c).toBe(-d.get(5)!.c);
    expect(d.get(3)!.y).toBeCloseTo(gapToY(-3), 6);
    expect(d.get(3)!.k + 0).toBe(0);
    expect(d.get(4)!.k).toBe(1);
    expect(l.groups[0]).toMatchObject({ size: 3, own: false, k: -0.5 });
    expect(l.groups[2]).toMatchObject({ size: 2, own: false, k: 0.5 });
  });

  it('draws a group 3 s behind an away player at its true place', () => {
    const l = layoutRadar([group([0], 0), group([1, 2], -3)], DESK);
    expect(Math.abs(l.dots.find((d) => d.kit === 1)!.y - gapToY(-3))).toBeLessThan(1);
  });

  it('pins a group far beyond the end near the top, above the 5 s tick', () => {
    const l = layoutRadar([group([1], 60), group([0], 0)], DESK);
    const y = yOf(l, 1, DESK.pitch);
    expect(y).toBeLessThan(gapToY(5));
    expect(y).toBeGreaterThanOrEqual(DESK.pitch / 2 - 1e-9);
    expect(y).toBeLessThan(EDGE + 1);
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

  it('never merges or moves clusters because of a non-finite gap', () => {
    const l = layoutRadar([group([1], 6), group([2], NaN), group([0], 0), group([3], -3)], LAND);
    for (const d of l.dots) expect(Number.isFinite(d.y)).toBe(true);
    expect(yOf(l, 1, LAND.pitch)).toBeLessThan(yOf(l, 2, LAND.pitch));
    expect(yOf(l, 2, LAND.pitch)).toBeLessThan(YOU_Y);
  });
});

/** Overlap test in pixels, including the zig-zag columns. */
const overlaps = (l: RadarLayout, lanePx: ReturnType<typeof lane>): string[] => {
  const px = l.dots.map((d) => ({
    kit: d.kit,
    x: d.c * lanePx.zz,
    y: (d.y / 100) * lanePx.height + d.k * lanePx.pitchPx,
    r: (d.isPlayer ? lanePx.you : lanePx.dot) / 2,
  }));
  const bad: string[] = [];
  for (const a of px)
    for (const b of px)
      if (a.kit < b.kit && Math.hypot(a.x - b.x, a.y - b.y) < a.r + b.r - 1e-6)
        bad.push(`${a.kit}/${b.kit}`);
  return bad;
};

describe('layoutRadar: your own group at real gaps', () => {
  const at = (kit: number, gap: number, metres: number) => ({ kit, gap, s: 1000 + metres });

  it('draws a lone chaser 0.9 s back at its real gap, clear of YOU, not tucked', () => {
    const riders = [at(0, 0, 0), at(1, -0.9, -18), at(2, -2.2, -44)];
    const l = layoutRadar([group([0, 1], 0), group([2], -2.2)], { ...DESK, riders });
    const chaser = yOf(l, 1, DESK.pitch);
    expect(chaser).toBeCloseTo(gapToY(-0.9), 6);
    expect(chaser - YOU_Y).toBeGreaterThanOrEqual(CLEAR * DESK.pitch - 1e-9);
  });

  it('tucks a rider within the draft range directly against YOU', () => {
    const { maxGap } = TUNING.draft;
    const riders = [at(0, 0, 0), at(1, -0.4, -(maxGap - 0.5))];
    const l = layoutRadar([group([0, 1], 0)], { ...DESK, riders });
    expect(l.dots.find((d) => d.kit === 1)).toMatchObject({ y: YOU_Y, k: 1, c: 0 });
  });

  it('does not tuck a rider just beyond the draft range', () => {
    const { maxGap } = TUNING.draft;
    const riders = [at(0, 0, 0), at(1, -0.6, -(maxGap + 0.5))];
    const l = layoutRadar([group([0, 1], 0)], { ...DESK, riders });
    expect(yOf(l, 1, DESK.pitch) - YOU_Y).toBeGreaterThanOrEqual(CLEAR * DESK.pitch - 1e-9);
  });

  it('tucks a wheel you are sitting on, above you', () => {
    const riders = [at(1, 0.3, 6), at(0, 0, 0)];
    const l = layoutRadar([group([1, 0], 0)], { ...DESK, riders });
    expect(l.dots.find((d) => d.kit === 1)).toMatchObject({ y: YOU_Y, k: -1 });
  });

  it('keeps a tight bunch at near-zero gaps from overlapping, on both lanes', () => {
    for (const ln of [DESK, LAND]) {
      const kits = [1, 2, 3, 0, 4, 5];
      const riders = kits.map((k, i) => at(k, (3 - i) * 0.01, (3 - i) * 0.2));
      const l = layoutRadar([group(kits, 0)], { ...ln, riders });
      expect(overlaps(l, ln)).toEqual([]);
    }
  });

  it('keeps a stretched own group from pushing the groups behind it off the lane', () => {
    const kits = [0, 1, 2, 3];
    const riders = [at(0, 0, 0), at(1, -1, -20), at(2, -2, -40), at(3, -3, -60)].concat([
      at(4, -4.1, -82),
      at(5, -4.2, -84),
    ]);
    const l = layoutRadar([group(kits, 0), group([4, 5], -4.1)], { ...LAND, riders });
    const last = Math.max(...l.dots.map((d) => d.y + d.k * LAND.pitch));
    expect(last).toBeLessThanOrEqual(100 - LAND.pitch / 2 + 1e-9);
  });

  it('pushes the next group out past a stretched own group, never into it', () => {
    const riders = [at(0, 0, 0), at(1, -0.9, -18), at(2, -2.2, -44)];
    const l = layoutRadar([group([0, 1], 0), group([2], -2.2)], { ...DESK, riders });
    expect(yOf(l, 2, DESK.pitch) - yOf(l, 1, DESK.pitch)).toBeGreaterThanOrEqual(
      CLEAR * DESK.pitch - 1e-9,
    );
  });
});

describe('layoutRadar: nudging apart only when clusters would collide', () => {
  it('keeps two groups 0.3 s apart as two clusters with 1.5 pitches between them', () => {
    const l = layoutRadar([group([1, 2], 5.3), group([3, 4], 5), group([0], 0)], LAND);
    const nearTop = Math.min(yOf(l, 3, LAND.pitch), yOf(l, 4, LAND.pitch));
    const farBottom = Math.max(yOf(l, 1, LAND.pitch), yOf(l, 2, LAND.pitch));
    expect(nearTop - farBottom).toBeGreaterThanOrEqual(CLEAR * LAND.pitch - 1e-9);
  });

  it('nudges the farther group outward, never the nearer one toward you', () => {
    const l = layoutRadar([group([1], 5.3), group([3], 5), group([0], 0)], LAND);
    expect(yOf(l, 3, LAND.pitch)).toBeCloseTo(gapToY(5), 6);
    expect(yOf(l, 1, LAND.pitch)).toBeLessThan(gapToY(5.3));
  });

  it('keeps groups at their true place when they are clear of each other', () => {
    const l = layoutRadar([group([1], 9), group([2], 4), group([0], 0), group([3], -5)], DESK);
    expect(yOf(l, 2, DESK.pitch)).toBeCloseTo(gapToY(4), 6);
    expect(yOf(l, 1, DESK.pitch)).toBeCloseTo(gapToY(9), 6);
    expect(yOf(l, 3, DESK.pitch)).toBeCloseTo(gapToY(-5), 6);
  });

  it('draws six riders in one bunch two-abreast without overlap, front highest', () => {
    for (const ln of [DESK, LAND]) {
      const l = layoutRadar([group([1, 2, 3, 0, 4, 5], 0)], ln);
      expect(overlaps(l, ln)).toEqual([]);
      const ys = [1, 2, 3, 0, 4, 5].map((k) => yOf(l, k, ln.pitch));
      for (let i = 1; i < ys.length; i++) expect(ys[i]!).toBeGreaterThan(ys[i - 1]!);
      // two-abreast: five gaps cost about 2.5 pitches, not 5
      expect(ys[5]! - ys[0]!).toBeCloseTo(2.5 * ln.pitch, 6);
    }
  });

  it('never overlaps dots of any group across a sweep of gaps and sizes', () => {
    for (const ln of [DESK, LAND]) {
      for (let a = 1.2; a < 14; a += 0.7) {
        for (let b = 0.2; b < 3; b += 0.4) {
          const groups = [
            group([1, 2], a + b + 1),
            group([3], a),
            group([0, 5], 0),
            group([4], -a),
          ];
          expect(overlaps(layoutRadar(groups, ln), ln)).toEqual([]);
        }
      }
    }
  });

  it('keeps the running order: groups further up the road sit higher', () => {
    const l = layoutRadar([group([1], 9), group([2], 9.1), group([0], 0)], LAND);
    expect(yOf(l, 1, LAND.pitch)).toBeLessThan(yOf(l, 2, LAND.pitch));
    expect(yOf(l, 2, LAND.pitch)).toBeLessThan(YOU_Y);
  });
});

describe('layoutRadar: the ref', () => {
  const gaps = (kits: number[], gap: number): { kit: number; gap: number }[] =>
    kits.map((kit) => ({ kit, gap }));

  it('draws a ref 0.5 s ahead of a six-rider bunch above its front dot', () => {
    const riders = [
      { kit: 1, gap: 0.4 },
      { kit: 2, gap: 0.3 },
      { kit: 3, gap: 0.1 },
      { kit: 0, gap: 0 },
      { kit: 4, gap: -0.2 },
      { kit: 5, gap: -0.4 },
    ];
    const l = layoutRadar([group([1, 2, 3, 0, 4, 5], 0)], { ...DESK, motoGap: 0.5, riders });
    const front = Math.min(...l.dots.map((d) => d.y + d.k * DESK.pitch));
    expect(l.motoY).toBeLessThan(front);
  });

  it('draws a ref between two groups between their dots', () => {
    const groups = [group([1], 4), group([0], 0)];
    const l = layoutRadar(groups, {
      ...DESK,
      motoGap: 2,
      riders: [...gaps([1], 4), ...gaps([0], 0)],
    });
    expect(l.motoY).toBeLessThan(YOU_Y);
    expect(l.motoY).toBeGreaterThan(yOf(l, 1, DESK.pitch));
  });

  it('draws a ref behind everyone below the last rider, and keeps its box in the lane', () => {
    const groups = [group([0], 0), group([1], -3)];
    const riders = [...gaps([0], 0), ...gaps([1], -3)];
    const behind = layoutRadar(groups, { ...DESK, motoGap: -8, riders });
    expect(behind.motoY).toBeGreaterThan(yOf(behind, 1, DESK.pitch));
    expect(behind.motoY).toBeLessThanOrEqual(100 - DESK.motoBox / 2);
    const far = layoutRadar(groups, { ...DESK, motoGap: 1e6, riders });
    expect(far.motoY).toBeGreaterThanOrEqual(DESK.motoBox / 2);
    const farLand = layoutRadar(groups, { ...LAND, motoGap: 1e6, riders });
    expect(farLand.motoY - LAND.motoBox / 2).toBeGreaterThanOrEqual(-1e-9);
  });

  it('keeps the ref on the right side of every dot across a sweep', () => {
    const riders = [
      { kit: 1, gap: 6 },
      { kit: 2, gap: 5.6 },
      { kit: 0, gap: 0 },
      { kit: 3, gap: 0.5 },
      { kit: 4, gap: -4 },
    ];
    const groups = [group([1, 2], 5.6), group([3, 0], 0), group([4], -4)];
    for (let m = -8; m <= 9; m += 0.25) {
      const l = layoutRadar(groups, { ...LAND, motoGap: m, riders });
      for (const r of riders) {
        const y = yOf(l, r.kit, LAND.pitch);
        if (m > r.gap + 1e-9) expect(l.motoY).toBeLessThanOrEqual(y + 1e-9);
        if (m < r.gap - 1e-9) expect(l.motoY).toBeGreaterThanOrEqual(y - 1e-9);
      }
    }
  });
});

describe('layoutRadar: gap chips and tick labels', () => {
  const both = { chips: { ahead: true, behind: true } };

  it('puts a chip in the middle of the empty stretch each way', () => {
    const l = layoutRadar([group([1], 6), group([0], 0), group([2], -5)], { ...DESK, ...both });
    expect(l.chipAhead!.above).toBe(false);
    expect(l.chipAhead!.y).toBeLessThan(YOU_Y);
    expect(l.chipAhead!.y).toBeGreaterThan(yOf(l, 1, DESK.pitch));
    expect(l.chipBehind!.y).toBeGreaterThan(YOU_Y);
    expect(l.chipBehind!.y).toBeLessThan(yOf(l, 2, DESK.pitch));
  });

  it('has no chip when it is not asked for, or there is no group', () => {
    const l = layoutRadar([group([1], 6), group([0], 0)], {
      ...DESK,
      chips: { ahead: false, behind: true },
    });
    expect(l.chipAhead).toBeNull();
    expect(l.chipBehind).toBeNull();
    expect(layoutRadar([group([0, 1], 0)], { ...DESK, ...both }).chipAhead).toBeNull();
  });

  it('sits beside the far group when the stretch is shorter than the chip', () => {
    const l = layoutRadar([group([1, 2, 3], 0.4), group([0], 0)], {
      ...LAND,
      chips: { ahead: true, behind: false },
    });
    expect(l.chipAhead!.above).toBe(true);
    expect(l.chipAhead!.y).toBeGreaterThan(0);
    expect(l.chipAhead!.y).toBeLessThan(100);
  });

  it('hides the label of a tick that a foreign group count sits on', () => {
    const none = layoutRadar([group([0], 0)], DESK);
    expect(none.tickHidden).toEqual([false, false, false, false]);
    const l = layoutRadar([group([1, 2], 1), group([0], 0)], DESK);
    expect(l.tickHidden[2]).toBe(true); // the +1 s tick
    expect(l.tickHidden[0]).toBe(false);
  });
});

describe('placeChip', () => {
  it('takes the middle of a stretch that fits the chip', () => {
    expect(placeChip(10, 40, 10, [], 99)).toEqual({ y: 75, above: false });
  });
  it('slides along the stretch past an obstacle in the middle', () => {
    const spot = placeChip(10, 60, 10, [[20, 30]], 99);
    const at = 100 - spot.y;
    expect(spot.above).toBe(false);
    expect(at - 5).toBeGreaterThanOrEqual(10);
    expect(at + 5).toBeLessThanOrEqual(60);
    expect(at + 5 <= 20 || at - 5 >= 30).toBe(true);
  });
  it('keeps a chip beside a group near an end of the lane inside the lane', () => {
    expect(placeChip(0, 3, 10, [], 1).y).toBe(95);
    expect(placeChip(0, 3, 10, [], 99).y).toBe(5);
  });
  it('falls back beside the far group when nothing fits', () => {
    expect(placeChip(10, 14, 10, [], 77)).toEqual({ y: 23, above: true });
    expect(placeChip(10, 40, 10, [[0, 100]], 77)).toEqual({ y: 23, above: true });
  });
});

const neighbour = (seconds: number, trend: NeighbourGap['trend']): NeighbourGap => ({
  seconds,
  size: 1,
  trend,
});

describe('chipView', () => {
  it('is null without a neighbour or with a non-finite gap', () => {
    expect(chipView(null)).toBeNull();
    expect(chipView(neighbour(NaN, 'steady'))).toBeNull();
    expect(chipView(neighbour(Infinity, 'steady'))).toBeNull();
  });
  it('closing is filled with ▶◀, opening is outlined with ◀▶, steady is plain with =', () => {
    expect(chipView(neighbour(2.1, 'closing'))).toEqual({
      text: '2.1 s',
      arrow: '▶◀',
      trend: 'closing',
    });
    expect(chipView(neighbour(2.1, 'opening'))).toEqual({
      text: '2.1 s',
      arrow: '◀▶',
      trend: 'opening',
    });
    expect(chipView(neighbour(2.1, 'steady'))).toEqual({
      text: '2.1 s',
      arrow: '=',
      trend: 'steady',
    });
  });
  it('never shows a negative zero', () => {
    expect(chipView(neighbour(-0, 'steady'))!.text).toBe('0.0 s');
    expect(chipView(neighbour(-0.04, 'steady'))!.text).toBe('0.0 s');
    expect(chipView(neighbour(0.05, 'steady'))!.text).toBe('0.1 s');
  });
});

const sit = (over: Partial<Situation>): Situation => ({
  groups: [group([0, 1, 2], 0)],
  ahead: null,
  behind: null,
  offTheBack: false,
  away: false,
  moto: { gap: 0, watching: false },
  chase: 1,
  ...over,
});

describe('stateKey / stateView', () => {
  it('names the bunch with its size (two is a bunch, not SOLO), or SOLO for one rider', () => {
    expect(stateKey(sit({ groups: [group([0, 1], 0)] }))).toBe('bunch:2');
    expect(stateView('bunch:2').lines).toEqual(['IN THE', 'BUNCH ×2']);
    expect(stateKey(sit({}))).toBe('bunch:3');
    expect(stateView('bunch:3')).toEqual({ lines: ['IN THE', 'BUNCH ×3'], tone: '' });
    expect(stateKey(sit({ groups: [group([0], 0)] }))).toBe('solo');
    expect(stateView('solo').lines).toEqual(['SOLO']);
  });
  it('says OFF THE BACK in hot, AWAY in gold; away wins', () => {
    expect(stateKey(sit({ offTheBack: true }))).toBe('back');
    expect(stateView('back')).toEqual({ lines: ['OFF THE', 'BACK'], tone: 'hot' });
    expect(stateKey(sit({ away: true }))).toBe('away');
    expect(stateView('away')).toEqual({ lines: ['AWAY'], tone: 'gold' });
    expect(stateKey(sit({ away: true, offTheBack: true }))).toBe('away');
  });
  it('wraps only at word breaks and never truncates', () => {
    for (const key of ['bunch:6', 'back', 'away', 'solo'])
      expect(stateView(key).lines.join(' ')).toBe(
        { 'bunch:6': 'IN THE BUNCH ×6', back: 'OFF THE BACK', away: 'AWAY', solo: 'SOLO' }[key],
      );
  });
  it('survives a situation with no player group', () => {
    expect(stateKey(sit({ groups: [] }))).toBe('solo');
  });
});

describe('chaseLines', () => {
  it('is the bonus as a whole percent over CHASE while there is one', () => {
    expect(chaseLines(1.18)).toEqual(['CHASE', '+18%']);
    expect(chaseLines(1.3)).toEqual(['CHASE', '+30%']);
  });
  it('is empty without a bonus or with junk', () => {
    for (const bad of [1, 1.004, 0.9, NaN]) expect(chaseLines(bad)).toEqual([]);
  });
});
