import { describe, expect, it } from 'vitest';
import type { NeighbourGap, RaceGroup, Situation, SituationRider } from '../../game/situation';
import {
  chaseText,
  chipView,
  EDGE,
  gapOffset,
  gapToX,
  layoutRadar,
  PITCH_PCT,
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

describe('layoutRadar', () => {
  it('anchors your group on the fixed YOU dot, riders ahead of you to the right', () => {
    const l = layoutRadar([group([3, 0, 4], 0)]);
    const byKit = new Map(l.dots.map((d) => [d.kit, d]));
    expect(byKit.get(0)).toMatchObject({ x: YOU_AT, k: 0, isPlayer: true });
    expect(byKit.get(3)).toMatchObject({ x: YOU_AT, k: 1 });
    expect(byKit.get(4)).toMatchObject({ x: YOU_AT, k: -1 });
  });

  it('lays a group ahead out front-to-right from its nearest (rear) rider', () => {
    const l = layoutRadar([group([1, 2, 5], 4), group([0], 0)]);
    const d = new Map(l.dots.map((x) => [x.kit, x]));
    expect(d.get(5)).toMatchObject({ x: gapToX(4), k: 0 });
    expect(d.get(2)!.k).toBe(1);
    expect(d.get(1)!.k).toBe(2);
    expect(l.groups[0]).toMatchObject({ size: 3, own: false, k: 1 });
  });

  it('lays a group behind out from its front rider, backwards', () => {
    const l = layoutRadar([group([0], 0), group([3, 4], -3)]);
    const d = new Map(l.dots.map((x) => [x.kit, x]));
    expect(d.get(3)!.x).toBeCloseTo(gapToX(-3), 6);
    expect(d.get(3)!.k + 0).toBe(0);
    expect(d.get(4)!.k).toBe(-1);
    expect(l.groups[1]).toMatchObject({ size: 2, own: false, k: -0.5 });
  });

  it('keeps every dot at least one pitch from every other, even when groups crowd', () => {
    const cases = [
      [group([1, 2], 3), group([3], 3.4), group([0, 4], 0), group([5], -1.2)],
      [
        group([1], 9),
        group([2], 9.5),
        group([3], 10),
        group([0], 0),
        group([4], -9),
        group([5], -9.2),
      ],
      [group([1, 2, 3, 4, 5], 6), group([0], 0)],
    ];
    for (const groups of cases) {
      const xs = layoutRadar(groups).dots.map((d) => d.x + d.k * PITCH_PCT);
      xs.sort((a, b) => a - b);
      for (let i = 1; i < xs.length; i++)
        expect(xs[i]! - xs[i - 1]!).toBeGreaterThanOrEqual(PITCH_PCT - 1e-9);
    }
  });

  it('keeps the running order: groups further up the road sit further right', () => {
    const l = layoutRadar([group([1], 9), group([2], 9.1), group([0], 0)]);
    const d = new Map(l.dots.map((x) => [x.kit, x.x]));
    expect(d.get(1)!).toBeGreaterThan(d.get(2)!);
    expect(d.get(2)!).toBeGreaterThan(YOU_AT);
  });

  it('puts the gap-chip midpoints between your group and its neighbours, or null', () => {
    const l = layoutRadar([group([1], 4), group([0], 0), group([2], -3)]);
    expect(l.aheadMid).toBeCloseTo((YOU_AT + gapToX(4)) / 2, 6);
    expect(l.behindMid).toBeCloseTo((YOU_AT + gapToX(-3)) / 2, 6);
    const solo = layoutRadar([group([0, 1], 0)]);
    expect(solo.aheadMid).toBeNull();
    expect(solo.behindMid).toBeNull();
  });

  it('carries effort flags onto the dots', () => {
    const g: RaceGroup = {
      riders: [rider(1, { effort: 'rivet' }), rider(0), rider(2, { windUp: true })],
      size: 3,
      hasPlayer: true,
      gap: 0,
    };
    const d = new Map(layoutRadar([g]).dots.map((x) => [x.kit, x]));
    expect(d.get(1)!.rivet).toBe(true);
    expect(d.get(1)!.windUp).toBe(false);
    expect(d.get(2)!.windUp).toBe(true);
    expect(d.get(0)!.rivet).toBe(false);
  });

  it('survives having no player group', () => {
    expect(layoutRadar([group([1], 3)]).dots).toEqual([]);
  });
});

const neighbour = (seconds: number, trend: NeighbourGap['trend']): NeighbourGap => ({
  seconds,
  size: 1,
  trend,
});

describe('chipView', () => {
  it('is null without a neighbour', () => {
    expect(chipView(null, 'ahead')).toBeNull();
    expect(chipView(null, 'behind')).toBeNull();
  });
  it('shows seconds to one decimal with a direction arrow and a trend tone', () => {
    expect(chipView(neighbour(2.1, 'closing'), 'ahead')).toEqual({
      text: '2.1 s',
      arrow: '◀',
      trend: 'closing',
    });
    expect(chipView(neighbour(2.1, 'opening'), 'ahead')).toEqual({
      text: '2.1 s',
      arrow: '▶',
      trend: 'opening',
    });
    expect(chipView(neighbour(2.1, 'steady'), 'ahead')!.arrow).toBe('=');
  });
  it('points the arrow toward you when the group behind closes', () => {
    expect(chipView(neighbour(4, 'closing'), 'behind')!.arrow).toBe('▶');
    expect(chipView(neighbour(4, 'opening'), 'behind')!.arrow).toBe('◀');
  });
  it('never shows NaN or a negative zero', () => {
    expect(chipView(neighbour(NaN, 'steady'), 'ahead')!.text).toBe('— s');
    expect(chipView(neighbour(-0, 'steady'), 'ahead')!.text).toBe('0.0 s');
    expect(chipView(neighbour(-0.04, 'steady'), 'ahead')!.text).toBe('0.0 s');
    expect(chipView(neighbour(0.05, 'steady'), 'ahead')!.text).toBe('0.1 s');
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
  it('names the bunch with its size, or SOLO for one rider', () => {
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
