import { describe, expect, it } from 'vitest';
import type { NeighbourGap, RaceGroup, Situation, SituationRider } from '../../game/situation';
import {
  chaseText,
  chipView,
  CLEAR,
  placeChip,
  EDGE,
  gapOffset,
  gapToX,
  layoutRadar,
  stateKey,
  stateView,
  YOU_AT,
} from './bunch';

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

describe('gapToX', () => {
  it('puts the player at 36%, ahead to the right and behind to the left, inside the edges', () => {
    expect(gapToX(0)).toBe(YOU_AT);
    expect(gapToX(2)).toBeGreaterThan(YOU_AT);
    expect(gapToX(-2)).toBeLessThan(YOU_AT);
    expect(gapToX(1e6)).toBeLessThanOrEqual(100 - EDGE);
    expect(gapToX(-1e6)).toBeGreaterThanOrEqual(EDGE);
    // more room ahead than behind
    expect(gapToX(5) - YOU_AT).toBeGreaterThan(YOU_AT - gapToX(-5));
  });
});

const px = (pitchPx: number, lanePx: number) => ({
  pitch: (pitchPx / lanePx) * 100,
  chipW: (56 / lanePx) * 100,
  motoW: (44 / lanePx) * 100,
  motoBox: (16 / lanePx) * 100,
  tickW: (14 / lanePx) * 100,
  youW: (28 / lanePx) * 100,
});
const DESK = px(12, 1012);
const LAND = px(8, 188);
const dotXs = (l: ReturnType<typeof layoutRadar>, pitch: number): number[] =>
  l.dots.map((d) => d.x + d.k * pitch);
const xOf = (l: ReturnType<typeof layoutRadar>, kit: number, pitch: number): number => {
  const d = l.dots.find((x) => x.kit === kit)!;
  return d.x + d.k * pitch;
};

describe('layoutRadar: true positions', () => {
  it('anchors your group on the fixed YOU dot, riders ahead of you to the right', () => {
    const l = layoutRadar([group([3, 0, 4], 0)], DESK);
    const byKit = new Map(l.dots.map((d) => [d.kit, d]));
    expect(byKit.get(0)).toMatchObject({ x: YOU_AT, k: 0, isPlayer: true });
    expect(byKit.get(3)).toMatchObject({ x: YOU_AT, k: 1 });
    expect(byKit.get(4)).toMatchObject({ x: YOU_AT, k: -1 });
  });

  it('draws a group 7.6 s up the road at its true place on a wide lane', () => {
    const l = layoutRadar([group([1], 7.6), group([0], 0)], DESK);
    expect(xOf(l, 1, DESK.pitch)).toBeCloseTo(gapToX(7.6), 0);
    expect(Math.abs(xOf(l, 1, DESK.pitch) - gapToX(7.6))).toBeLessThan(1);
  });

  it('moves a closing group monotonically toward you at every step, 7.6 s to 2.8 s', () => {
    let last = Infinity;
    for (let gap = 7.6; gap >= 2.8 - 1e-9; gap -= 0.2) {
      const l = layoutRadar([group([1, 2, 3, 4], gap), group([0, 5], 0)], DESK);
      const x = xOf(l, 4, DESK.pitch); // the rear (nearest) rider of the group ahead
      expect(x).toBeLessThan(last);
      last = x;
    }
  });

  it('lays a group ahead out from its rear rider forward, and one behind from its front rider back', () => {
    const l = layoutRadar([group([1, 2, 5], 4), group([0], 0), group([3, 4], -3)], DESK);
    const d = new Map(l.dots.map((x) => [x.kit, x]));
    expect(d.get(5)).toMatchObject({ k: 0 });
    expect(d.get(2)!.k).toBe(1);
    expect(d.get(1)!.k).toBe(2);
    expect(d.get(3)!.x).toBeCloseTo(gapToX(-3), 6);
    expect(d.get(3)!.k + 0).toBe(0);
    expect(d.get(4)!.k).toBe(-1);
    expect(l.groups[0]).toMatchObject({ size: 3, own: false, k: 1 });
    expect(l.groups[2]).toMatchObject({ size: 2, own: false, k: -0.5 });
  });

  it('draws a group 3 s behind an away player at its true place', () => {
    const l = layoutRadar([group([0], 0), group([1, 2], -3)], DESK);
    expect(Math.abs(l.dots.find((d) => d.kit === 1)!.x - gapToX(-3))).toBeLessThan(1);
  });

  it('pins a group far beyond the edge at the edge, right of the 5 s tick', () => {
    const l = layoutRadar([group([1], 60), group([0], 0)], DESK);
    const x = xOf(l, 1, DESK.pitch);
    expect(x).toBeGreaterThan(gapToX(5));
    expect(x).toBeLessThanOrEqual(100 - EDGE + 1e-9);
    expect(x).toBeGreaterThan(100 - EDGE - 1);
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
    for (const d of l.dots) expect(Number.isFinite(d.x)).toBe(true);
    const x1 = xOf(l, 1, LAND.pitch);
    const x2 = xOf(l, 2, LAND.pitch);
    expect(x1).toBeGreaterThan(x2);
    expect(x2).toBeGreaterThan(YOU_AT);
  });
});

describe('layoutRadar: nudging apart only when clusters would collide', () => {
  it('draws two groups 0.3 s apart as two clusters with 1.5 pitches between them on a 188 px lane', () => {
    const l = layoutRadar([group([1, 2], 5.3), group([3, 4], 5), group([0], 0)], LAND);
    const near = Math.max(xOf(l, 3, LAND.pitch), xOf(l, 4, LAND.pitch));
    const far = Math.min(xOf(l, 1, LAND.pitch), xOf(l, 2, LAND.pitch));
    expect(far - near).toBeGreaterThanOrEqual(CLEAR * LAND.pitch - 1e-9);
  });

  it('nudges the farther group outward, never the nearer one toward you', () => {
    const l = layoutRadar([group([1], 5.3), group([3], 5), group([0], 0)], LAND);
    expect(xOf(l, 3, LAND.pitch)).toBeCloseTo(gapToX(5), 6);
    expect(xOf(l, 1, LAND.pitch)).toBeGreaterThan(gapToX(5.3));
  });

  it('keeps groups at their true place when they are clear of each other', () => {
    const l = layoutRadar([group([1], 9), group([2], 4), group([0], 0), group([3], -5)], DESK);
    expect(xOf(l, 2, DESK.pitch)).toBeCloseTo(gapToX(4), 6);
    expect(xOf(l, 1, DESK.pitch)).toBeCloseTo(gapToX(9), 6);
    expect(xOf(l, 3, DESK.pitch)).toBeCloseTo(gapToX(-5), 6);
  });

  it('never overlaps dots of different groups across a sweep of gaps', () => {
    for (const lane of [DESK, LAND]) {
      for (let a = 1.2; a < 14; a += 0.7) {
        for (let b = 0.2; b < 3; b += 0.4) {
          const groups = [
            group([1, 2], a + b + 1),
            group([3], a),
            group([0], 0),
            group([4], -a),
            group([5], -a - b),
          ];
          const l = layoutRadar(groups, lane);
          const owner = new Map<number, number>();
          groups.forEach((g, gi) => g.riders.forEach((r) => owner.set(r.kit, gi)));
          for (const p of l.dots)
            for (const q2 of l.dots) {
              if (p.kit >= q2.kit || owner.get(p.kit) === owner.get(q2.kit)) continue;
              const dist = Math.abs(p.x + p.k * lane.pitch - (q2.x + q2.k * lane.pitch));
              expect(dist).toBeGreaterThanOrEqual(lane.pitch - 1e-9);
            }
        }
      }
    }
  });

  it('keeps the running order: groups further up the road sit further right', () => {
    const l = layoutRadar([group([1], 9), group([2], 9.1), group([0], 0)], LAND);
    expect(xOf(l, 1, LAND.pitch)).toBeGreaterThan(xOf(l, 2, LAND.pitch));
    expect(xOf(l, 2, LAND.pitch)).toBeGreaterThan(YOU_AT);
  });
});

describe('layoutRadar: the ref', () => {
  const gaps = (kits: number[], gap: number): { kit: number; gap: number }[] =>
    kits.map((kit) => ({ kit, gap }));

  it('draws a ref 0.5 s ahead of a six-rider bunch right of its front dot', () => {
    const bunch = group([1, 2, 3, 0, 4, 5], 0);
    const riders = [
      { kit: 1, gap: 0.4 },
      { kit: 2, gap: 0.3 },
      { kit: 3, gap: 0.1 },
      { kit: 0, gap: 0 },
      { kit: 4, gap: -0.2 },
      { kit: 5, gap: -0.4 },
    ];
    const l = layoutRadar([bunch], { ...DESK, motoGap: 0.5, riders });
    const front = Math.max(...dotXs(l, DESK.pitch));
    expect(l.motoX).toBeGreaterThan(front);
  });

  it('draws a ref between two groups between their dots', () => {
    const groups = [group([1], 4), group([0], 0)];
    const l = layoutRadar(groups, {
      ...DESK,
      motoGap: 2,
      riders: [...gaps([1], 4), ...gaps([0], 0)],
    });
    expect(l.motoX).toBeGreaterThan(YOU_AT);
    expect(l.motoX).toBeLessThan(xOf(l, 1, DESK.pitch));
  });

  it('draws a ref behind everyone left of the last rider, and clamps to the lane', () => {
    const groups = [group([0], 0), group([1], -3)];
    const riders = [...gaps([0], 0), ...gaps([1], -3)];
    const behind = layoutRadar(groups, { ...DESK, motoGap: -8, riders });
    expect(behind.motoX).toBeLessThan(xOf(behind, 1, DESK.pitch));
    expect(behind.motoX).toBeGreaterThanOrEqual(DESK.motoBox / 2);
    const far = layoutRadar(groups, { ...DESK, motoGap: 1e6, riders });
    expect(far.motoX).toBeLessThanOrEqual(100 - DESK.motoBox / 2);
    const farLand = layoutRadar(groups, { ...LAND, motoGap: 1e6, riders });
    expect(farLand.motoX + LAND.motoBox / 2).toBeLessThanOrEqual(100 + 1e-9);
  });

  it('keeps the ref on the right side of every dot across a sweep', () => {
    const riders = [
      { kit: 1, gap: 6 },
      { kit: 2, gap: 5.6 },
      { kit: 0, gap: 0 },
      { kit: 3, gap: -0.5 },
      { kit: 4, gap: -4 },
    ];
    const groups = [group([1, 2], 5.6), group([3, 0], 0), group([4], -4)];
    // `group([3, 0])` puts 3 ahead of you in the bunch, as its gap says.
    riders[3] = { kit: 3, gap: 0.5 };
    for (let m = -8; m <= 9; m += 0.25) {
      const l = layoutRadar(groups, { ...LAND, motoGap: m, riders });
      for (const r of riders) {
        const x = xOf(l, r.kit, LAND.pitch);
        if (m > r.gap + 1e-9) expect(l.motoX).toBeGreaterThanOrEqual(x - 1e-9);
        if (m < r.gap - 1e-9) expect(l.motoX).toBeLessThanOrEqual(x + 1e-9);
      }
    }
  });
});

describe('layoutRadar: gap chips and tick labels', () => {
  it('puts a chip at the middle of the empty stretch', () => {
    const l = layoutRadar([group([1], 6), group([0], 0), group([2], -5)], {
      ...DESK,
      chips: { ahead: true, behind: true },
    });
    expect(l.chipAhead!.above).toBe(false);
    expect(l.chipAhead!.x).toBeGreaterThan(YOU_AT);
    expect(l.chipAhead!.x).toBeLessThan(xOf(l, 1, DESK.pitch));
    expect(l.chipBehind!.x).toBeLessThan(YOU_AT);
    expect(l.chipBehind!.x).toBeGreaterThan(xOf(l, 2, DESK.pitch));
  });

  it('has no chip when it is not asked for, or there is no group', () => {
    const l = layoutRadar([group([1], 6), group([0], 0)], {
      ...DESK,
      chips: { ahead: false, behind: true },
    });
    expect(l.chipAhead).toBeNull();
    expect(l.chipBehind).toBeNull();
    expect(
      layoutRadar([group([0, 1], 0)], { ...DESK, chips: { ahead: true, behind: true } }).chipAhead,
    ).toBeNull();
  });

  it('anchors the chip above the far group when the stretch is narrower than the chip', () => {
    const l = layoutRadar([group([1, 2, 3], 1.2), group([0], 0)], {
      ...LAND,
      chips: { ahead: true, behind: false },
    });
    const centre = Math.min(...[1, 2, 3].map((k) => xOf(l, k, LAND.pitch))) + LAND.pitch;
    expect(l.chipAhead!.above).toBe(true);
    expect(l.chipAhead!.x).toBeCloseTo(centre, 6);
  });

  it('hides a tick label that a chip or the ref would sit on', () => {
    const base = layoutRadar([group([0], 0)], { ...DESK });
    expect(base.tickHidden).toEqual([false, false, false, false]);
    const withRef = layoutRadar([group([0], 0)], {
      ...DESK,
      motoGap: 1,
      riders: [{ kit: 0, gap: 0 }],
    });
    expect(withRef.tickHidden[2]).toBe(true); // the +1 s tick
    expect(withRef.tickHidden[0]).toBe(false);
  });

  it('hides YOU when the ref is drawn right on it below the dots', () => {
    const l = layoutRadar([group([0], 0)], {
      ...DESK,
      motoGap: 0,
      riders: [{ kit: 0, gap: 0 }],
      motoBelow: true,
    });
    expect(l.youHidden).toBe(true);
    expect(
      layoutRadar([group([0], 0)], { ...DESK, motoGap: 0, riders: [{ kit: 0, gap: 0 }] }).youHidden,
    ).toBe(false);
  });
});

describe('placeChip', () => {
  it('takes the middle of a stretch that fits the chip', () => {
    expect(placeChip(10, 40, 10, [], 99)).toEqual({ x: 25, above: false });
  });
  it('slides along the stretch past an obstacle in the middle', () => {
    const spot = placeChip(10, 60, 10, [[20, 30]], 99);
    expect(spot.above).toBe(false);
    expect(spot.x - 5).toBeGreaterThanOrEqual(10);
    expect(spot.x + 5).toBeLessThanOrEqual(60);
    expect(spot.x + 5 <= 20 || spot.x - 5 >= 30).toBe(true);
  });
  it('keeps a chip anchored over a group near an end of the lane inside the lane', () => {
    expect(placeChip(0, 3, 10, [], 1).x).toBe(5);
    expect(placeChip(0, 3, 10, [], 99).x).toBe(95);
  });
  it('falls back above the far group when nothing fits', () => {
    expect(placeChip(10, 14, 10, [], 77)).toEqual({ x: 77, above: true });
    expect(placeChip(10, 40, 10, [[0, 100]], 77)).toEqual({ x: 77, above: true });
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
      arrow: '\u25b6\u25c0',
      trend: 'closing',
    });
    expect(chipView(neighbour(2.1, 'opening'))).toEqual({
      text: '2.1 s',
      arrow: '\u25c0\u25b6',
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
    expect(stateView('bunch:2').text).toBe('IN THE BUNCH \u00d72');
    expect(stateKey(sit({}))).toBe('bunch:3');
    expect(stateView('bunch:3')).toEqual({ text: 'IN THE BUNCH ×3', tone: '' });
    expect(stateKey(sit({ groups: [group([0], 0)] }))).toBe('solo');
    expect(stateView('solo').text).toBe('SOLO');
  });
  it('says OFF THE BACK in hot, AWAY in gold; away wins', () => {
    expect(stateKey(sit({ offTheBack: true }))).toBe('back');
    expect(stateView('back')).toEqual({ text: 'OFF THE BACK', tone: 'hot' });
    expect(stateKey(sit({ away: true }))).toBe('away');
    expect(stateView('away')).toEqual({ text: 'AWAY', tone: 'gold' });
    expect(stateKey(sit({ away: true, offTheBack: true }))).toBe('away');
  });
  it('survives a situation with no player group', () => {
    expect(stateKey(sit({ groups: [] }))).toBe('solo');
  });
});

describe('chaseText', () => {
  it('is the bonus as a whole percent while there is one', () => {
    expect(chaseText(1.18)).toBe('CHASE +18%');
    expect(chaseText(1.3)).toBe('CHASE +30%');
  });
  it('is empty without a bonus or with junk', () => {
    expect(chaseText(1)).toBe('');
    expect(chaseText(1.004)).toBe('');
    expect(chaseText(0.9)).toBe('');
    expect(chaseText(NaN)).toBe('');
  });
});
