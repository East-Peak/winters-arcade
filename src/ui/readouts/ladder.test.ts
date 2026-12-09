import { describe, expect, it } from 'vitest';
import type { RiderReadout } from '../../game/readout';
import type { RaceGroup } from '../../game/situation';
import type { GapTrend } from './trend';
import {
  ladderEntries,
  layoutLabels,
  phoneEntries,
  trendTone,
  trendWord,
  type LabelInput,
  type LabelSize,
} from './ladder';

const NAMES = ['You', 'The Diesel', 'Featherweight', 'Metronome', 'The Limpet', 'Rookie'];
const rider = (kit: number, gap: number, v = 15, s = 1000 + gap * 15): RiderReadout => ({
  id: kit === 4 ? 'limpet' : `r${kit}`,
  name: NAMES[kit] as string,
  kit,
  isPlayer: kit === 0,
  place: kit + 1,
  s,
  v,
  gap,
  effort: 'cruising',
  windUp: false,
});
const group = (kits: number[], gap: number): RaceGroup => ({
  riders: kits.map((kit) => ({
    kit,
    isPlayer: kit === 0,
    effort: 'cruising' as const,
    windUp: false,
  })),
  size: kits.length,
  hasPlayer: kits.includes(0),
  gap,
});

describe('trendWord', () => {
  it('behind you: a shrinking gap is closing, a growing one is dropping', () => {
    expect(trendWord(-1, 'closing')).toBe('▲ closing');
    expect(trendWord(-1, 'opening')).toBe('▼ dropping');
  });

  it('ahead of you: a shrinking gap is you gaining, a growing one is them pulling away', () => {
    expect(trendWord(1, 'closing')).toBe("▲ you're gaining");
    expect(trendWord(1, 'opening')).toBe('▼ pulling away');
  });

  it('says nothing when the gap is steady, and nothing for a gap that is not a number', () => {
    expect(trendWord(-1, 'steady')).toBe('');
    expect(trendWord(1, 'steady')).toBe('');
    expect(trendWord(Number.NaN, 'closing')).toBe('');
  });
});

describe('trendTone', () => {
  it('is bad when the gap is going against you, good when it is going your way', () => {
    expect(trendTone('▲ closing')).toBe('bad');
    expect(trendTone('▼ pulling away')).toBe('bad');
    expect(trendTone('▼ dropping')).toBe('good');
    expect(trendTone("▲ you're gaining")).toBe('good');
    expect(trendTone('')).toBe('');
  });
});

describe('ladderEntries', () => {
  // The approved mockup: you lead alone, a chaser 0.9 s back, a bunch of four at 2.2 s.
  const groups = [group([0], 0), group([4], -0.9), group([1, 2, 3, 5], -2.2)];
  const riders = [
    rider(0, 0, 15),
    rider(4, -0.9, 16),
    rider(1, -2.2, 14),
    rider(2, -2.5, 14),
    rider(3, -2.9, 14),
    rider(5, -3.2, 14),
  ];
  // What each rider's gap did over the window: the chaser closed, the bunch fell away.
  const did = (kit: number): GapTrend => (kit === 4 ? 'closing' : kit === 0 ? 'steady' : 'opening');
  const entries = ladderEntries(groups, riders, did);

  it('is you, the nearest up the road, the nearest behind, the ref, then everyone else', () => {
    // Nobody is up the road here: you, the chaser, the ref, then the bunch.
    expect(entries.map((e) => e.kind)).toEqual(['you', 'lone', 'ref', 'group']);
  });

  it('puts the nearest neighbour each way ahead of the ref and of farther groups', () => {
    const e = ladderEntries(
      [group([1], 9), group([2, 3], 2), group([0], 0), group([4, 5], -1), group([6], -6)],
      [
        rider(0, 0),
        rider(1, 9),
        rider(2, 2),
        rider(3, 2.4),
        rider(4, -1),
        rider(5, -1.3),
        rider(6, -6),
      ],
    );
    expect(e.map((x) => x.key)).toEqual(['you', 'g2', 'g4', 'ref', 'k6', 'k1']);
  });

  it('names you, with where you are', () => {
    expect(entries[0]).toMatchObject({ title: 'You', sub: 'leading · alone', lines: 2 });
  });

  it('gives a lone rider their name, signed gap and a trend word', () => {
    const limpet = entries.find((e) => e.kind === 'lone');
    expect(limpet).toMatchObject({
      title: 'Wheelsucker',
      gap: '−0.9s',
      trend: '▲ closing',
      lines: 2,
      groupIndex: 1,
      kit: 4,
    });
  });

  it('gives a group one label: BUNCH ×n, the gap to its nearest rider, the kit pips', () => {
    const bunch = entries.find((e) => e.kind === 'group');
    expect(bunch).toMatchObject({
      title: 'BUNCH ×4',
      gap: '−2.2s',
      trend: '▼ dropping',
      groupIndex: 2,
    });
  });

  it('counts a group label as two lines even when steady: its gap sits under BUNCH ×n', () => {
    const steady = ladderEntries(
      [group([1, 2], 3), group([0], 0)],
      [rider(0, 0, 15), rider(1, 3, 15), rider(2, 3.2, 15)],
    );
    expect(steady.find((e) => e.kind === 'group')).toMatchObject({ trend: '', lines: 2 });
  });

  it('takes the trend from the gap, never from the speeds: a faster rider whose gap held is steady', () => {
    const e = ladderEntries(groups, riders, () => 'steady');
    expect(e.filter((x) => x.kind !== 'you' && x.kind !== 'ref').map((x) => x.trend)).toEqual([
      '',
      '',
    ]);
    // With no history to ask, nothing is claimed.
    expect(ladderEntries(groups, riders).map((x) => x.trend)).toEqual(['', '', '', '']);
  });

  it('puts the ref last, as a chip', () => {
    expect(entries.find((e) => e.kind === 'ref')).toMatchObject({
      kind: 'ref',
      title: 'REF MOTO',
      hasGap: false,
      lines: 1,
    });
  });

  it('signs a gap up the road with a plus, and leaves the trend out when steady', () => {
    const up = ladderEntries([group([2], 3), group([0], 0)], [rider(0, 0, 15), rider(2, 3, 15)]);
    expect(up.find((e) => e.kind === 'lone')).toMatchObject({
      gap: '+3.0s',
      trend: '',
      lines: 1,
    });
    expect(up[0]).toMatchObject({ sub: 'alone' });
  });

  it('labels a rider of your own group who is not on your wheel, and not one who is', () => {
    // Your group chains out to a rider 0.9 s back (13.5 m: beyond the draft range) and one on your wheel.
    const own = group([0, 1, 4], 0);
    const e = ladderEntries(
      [own],
      [rider(0, 0, 15, 1000), rider(1, -0.1, 15, 998.5), rider(4, -0.9, 16, 986.5)],
      did,
    );
    expect(e.filter((x) => x.kind === 'lone').map((x) => [x.title, x.gap, x.trend])).toEqual([
      ['Wheelsucker', '−0.9s', '▲ closing'],
    ]);
    expect(e[0]).toMatchObject({ title: 'You', sub: 'with 2' });
  });

  it('says who is with you when your group is more than you', () => {
    const e = ladderEntries([group([1, 0, 2], 0)], [rider(0, 0), rider(1, 0.2), rider(2, -0.2)]);
    expect(e[0]).toMatchObject({ title: 'You', sub: 'with 2' });
  });

  it('never prints NaN: a rider with no real gap has a name and no gap', () => {
    const e = ladderEntries(
      [group([0], 0), group([1], Number.NaN)],
      [rider(0, 0), rider(1, Number.NaN)],
    );
    expect(e.find((x) => x.kind === 'lone')).toMatchObject({ gap: '', hasGap: false });
  });
});

const SIZE: LabelSize = { line: 18, pad: 2, laneH: 400, leader: 8 };
const input = (key: string, kind: LabelInput['kind'], y: number, over = {}): LabelInput => ({
  key,
  kind,
  y,
  lines: 2,
  hasGap: true,
  ...over,
});
const heightOf = (lines: number): number => lines * SIZE.line + SIZE.pad;
const by = (out: ReturnType<typeof layoutLabels>, key: string) => out.find((o) => o.key === key)!;
const apart = (out: ReturnType<typeof layoutLabels>, a: string, b: string): number => {
  const [x, y] = [by(out, a), by(out, b)];
  return Math.abs(x.top - y.top) - (x.top < y.top ? x.height : y.height);
};

describe('layoutLabels', () => {
  it('puts every label level with its dot when there is room, with no leader', () => {
    const out = layoutLabels(
      [input('you', 'you', 248), input('a', 'lone', 150), input('b', 'group', 340)],
      SIZE,
    );
    expect(by(out, 'a').centre).toBeCloseTo(150, 5);
    expect(by(out, 'b').centre).toBeCloseTo(340, 5);
    expect(by(out, 'you').centre).toBeCloseTo(248, 5);
    expect(out.every((o) => !o.leader && o.mode === 'full')).toBe(true);
  });

  it('keeps two groups 0.2 s apart at least a label height apart, pushed away from you', () => {
    const out = layoutLabels(
      [input('you', 'you', 248), input('g1', 'group', 120), input('g2', 'group', 112)],
      SIZE,
    );
    expect(apart(out, 'g1', 'g2')).toBeGreaterThanOrEqual(-1e-9);
    // g1 is nearer you: it stays on its dot; g2 is moved up the lane, away from you.
    expect(by(out, 'g1').centre).toBeCloseTo(120, 5);
    expect(by(out, 'g2').centre).toBeLessThan(112);
    // Moved by more than 8 px: a leader line to its dot.
    expect(by(out, 'g2').leader).toBe(true);
    expect(by(out, 'g1').leader).toBe(false);
  });

  it('pushes labels below you downward, never toward you', () => {
    const out = layoutLabels(
      [input('you', 'you', 248), input('a', 'group', 300), input('b', 'group', 306)],
      SIZE,
    );
    expect(by(out, 'a').centre).toBeCloseTo(300, 5);
    expect(by(out, 'b').centre).toBeGreaterThan(306);
    expect(by(out, 'b').top).toBeGreaterThanOrEqual(by(out, 'a').top + by(out, 'a').height);
  });

  it('a chaser and the ref at the same height: both shown, apart, the ref moved away from you', () => {
    const out = layoutLabels(
      [
        input('you', 'you', 248),
        input('chaser', 'lone', 300),
        input('ref', 'ref', 300, { lines: 1, hasGap: false }),
      ],
      SIZE,
    );
    expect(by(out, 'chaser').mode).not.toBe('none');
    expect(by(out, 'ref').mode).toBe('full');
    expect(by(out, 'chaser').centre).toBeCloseTo(300, 5);
    expect(by(out, 'ref').top).toBeGreaterThanOrEqual(
      by(out, 'chaser').top + by(out, 'chaser').height,
    );
  });

  it('a lone rider whose label would collide shortens to the gap alone; the group label stays whole', () => {
    const out = layoutLabels(
      [input('you', 'you', 248), input('g', 'group', 300), input('l', 'lone', 306)],
      SIZE,
    );
    expect(by(out, 'g').mode).toBe('full');
    expect(by(out, 'l').mode).toBe('gap');
    expect(by(out, 'l').height).toBe(heightOf(1));
  });

  it('a lone label nearer you than a group it collides with shortens: the group still wins', () => {
    const out = layoutLabels(
      [input('you', 'you', 248), input('g', 'group', 306), input('l', 'lone', 300)],
      SIZE,
    );
    expect(by(out, 'g').mode).toBe('full');
    expect(by(out, 'l').mode).toBe('gap');
  });

  it('moves a label toward you only for the labels stacked beyond it at the same end', () => {
    // Two groups at the lane's end: both stay, stacked, the nearer one eased in by the other's height.
    const out = layoutLabels(
      [input('you', 'you', 248), input('a', 'group', 380), input('b', 'group', 390)],
      SIZE,
    );
    expect(by(out, 'a').mode).toBe('full');
    expect(by(out, 'b').mode).toBe('full');
    expect(by(out, 'b').top).toBeGreaterThanOrEqual(by(out, 'a').top + heightOf(2) - 1e-9);
    expect(by(out, 'b').top + heightOf(2)).toBeLessThanOrEqual(SIZE.laneH + 1e-9);
    // A lone label with nothing beyond it still never ends more than half its height toward you.
    const one = layoutLabels([input('you', 'you', 248), input('a', 'group', 395)], SIZE);
    expect(395 - by(one, 'a').centre).toBeLessThanOrEqual(heightOf(2) / 2 + 1e-9);
  });

  it('shows two groups at the same end with equal gaps, one above the other', () => {
    const out = layoutLabels(
      [input('you', 'you', 248), input('a', 'group', 12), input('b', 'group', 12)],
      SIZE,
    );
    expect(by(out, 'a').mode).toBe('full');
    expect(by(out, 'b').mode).toBe('full');
    expect(Math.abs(by(out, 'a').top - by(out, 'b').top)).toBeGreaterThanOrEqual(
      heightOf(2) - 1e-9,
    );
  });

  it('with six lone riders: five full labels, the sixth the gap alone, the rest nothing', () => {
    const lone = [30, 80, 130, 290, 335, 380].map((y, i) => input(`r${i}`, 'lone', y));
    const out = layoutLabels([input('you', 'you', 248), ...lone], SIZE);
    expect(out.map((o) => o.mode)).toEqual(['full', 'full', 'full', 'full', 'full', 'gap', 'none']);
  });

  it('a label with no gap number (the ref) is shown whole or not at all, never as a gap alone', () => {
    const ref = input('ref', 'ref', 200, { lines: 1, hasGap: false });
    const lone = (ys: number[]): LabelInput[] => ys.map((y, i) => input(`r${i}`, 'lone', y));
    const room = layoutLabels([input('you', 'you', 248), ...lone([60, 90, 330]), ref], SIZE);
    expect(by(room, 'ref').mode).toBe('full');
    const crowded = layoutLabels(
      [input('you', 'you', 248), ...lone([60, 90, 330, 380]), ref],
      SIZE,
    );
    expect(by(crowded, 'ref').mode).toBe('none');
    const beyond = layoutLabels(
      [input('you', 'you', 248), ...lone([60, 90, 120, 330, 380]), ref],
      SIZE,
    );
    expect(by(beyond, 'r4').mode).toBe('gap');
    expect(by(beyond, 'ref').mode).toBe('none');
  });

  it('keeps every shown label inside the lane, however far the stack is pushed', () => {
    const out = layoutLabels(
      [
        input('you', 'you', 248),
        input('a', 'group', 10),
        input('b', 'group', 8),
        input('c', 'group', 6),
        input('d', 'group', 395),
        input('e', 'group', 398),
      ],
      SIZE,
    );
    for (const o of out.filter((x) => x.mode !== 'none')) {
      expect(o.top).toBeGreaterThanOrEqual(-1e-9);
      expect(o.top + o.height).toBeLessThanOrEqual(SIZE.laneH + 1e-9);
    }
    const shown = out.filter((o) => o.mode !== 'none').sort((p, q) => p.top - q.top);
    for (let i = 1; i < shown.length; i++)
      expect(shown[i]!.top).toBeGreaterThanOrEqual(shown[i - 1]!.top + shown[i - 1]!.height - 1e-9);
  });

  it('on a lane too short for them all, drops the lowest priority first so none ever touch', () => {
    const small: LabelSize = { line: 16, pad: 2, laneH: 90, leader: 8 };
    const out = layoutLabels(
      [
        input('you', 'you', 56, { lines: 1 }),
        ...[10, 25, 40, 70, 85].map((y, i) => input(`r${i}`, 'group', y, { lines: 1 })),
      ],
      small,
    );
    const shown = out.filter((o) => o.mode !== 'none').sort((a, b) => a.top - b.top);
    expect(shown.length).toBeLessThan(6);
    expect(by(out, 'you').mode).toBe('full');
    for (let i = 1; i < shown.length; i++)
      expect(shown[i]!.top).toBeGreaterThanOrEqual(shown[i - 1]!.top + shown[i - 1]!.height - 1e-9);
    // What went is what ranked last: every label after the first dropped one is dropped too.
    const firstDropped = out.findIndex((o) => o.mode === 'none');
    expect(firstDropped).toBeGreaterThan(0);
    expect(out.slice(firstDropped).every((o) => o.mode === 'none')).toBe(true);
  });

  it('returns nothing for no labels, and keeps you fixed even when alone', () => {
    expect(layoutLabels([], SIZE)).toEqual([]);
    const alone = layoutLabels([input('you', 'you', 248)], SIZE);
    expect(alone[0]?.centre).toBeCloseTo(248, 5);
  });
});

describe('phoneEntries', () => {
  // You in a bunch: a lone rider 2.3 s up the road, one 1.1 s up, a chaser 0.8 s back, a bunch at 4 s back.
  const groups = [
    group([1], 2.3),
    group([2], 1.1),
    group([0], 0),
    group([4], -0.8),
    group([3, 5], -4),
  ];
  const riders = [
    rider(0, 0),
    rider(1, 2.3),
    rider(2, 1.1),
    rider(4, -0.8),
    rider(3, -4),
    rider(5, -4.2),
  ];
  const all = ladderEntries(groups, riders);

  it('keeps the signed seconds of each gap beside its text', () => {
    expect(all.find((e) => e.kit === 2)).toMatchObject({ gap: '+1.1s', seconds: 1.1 });
    expect(all.find((e) => e.kind === 'group')).toMatchObject({ gap: '−4.0s', seconds: -4 });
    expect(all.find((e) => e.kind === 'you')?.seconds).toBeNaN();
    expect(all.find((e) => e.kind === 'ref')?.seconds).toBeNaN();
  });

  it('a phone reads you and the nearest rider ahead and behind, one line each, and no ref chip', () => {
    const phone = phoneEntries(all);
    expect(phone.map((e) => [e.kind, e.gap])).toEqual([
      ['you', ''],
      ['lone', '+1.1s'],
      ['lone', '−0.8s'],
    ]);
    expect(phone.every((e) => e.lines === 1)).toBe(true);
  });

  it('leading or last, there is only one neighbour to show', () => {
    const leading = ladderEntries(
      [group([0], 0), group([1, 2], -1.5)],
      [rider(0, 0), rider(1, -1.5), rider(2, -1.7)],
    );
    expect(phoneEntries(leading).map((e) => [e.kind, e.gap])).toEqual([
      ['you', ''],
      ['group', '−1.5s'],
    ]);
    const alone = ladderEntries([group([0], 0)], [rider(0, 0)]);
    expect(phoneEntries(alone).map((e) => e.kind)).toEqual(['you']);
  });

  it('never picks a rider with no real gap', () => {
    const e = ladderEntries(
      [group([0], 0), group([1], Number.NaN)],
      [rider(0, 0), rider(1, Number.NaN)],
    );
    expect(phoneEntries(e).map((x) => x.kind)).toEqual(['you']);
  });
});
