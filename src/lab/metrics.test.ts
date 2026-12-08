import { describe, expect, it } from 'vitest';
import { quantile, summarizePersona, summarizeScenario, pooledFieldShares } from './metrics';
import { fakeRecord } from './testRecords';

describe('quantile', () => {
  it('interpolates between order statistics', () => {
    expect(quantile([1, 2, 3, 4], 0.5)).toBe(2.5);
    expect(quantile([5], 0.9)).toBe(5);
    expect(quantile([1, 2, 3, 4, 5], 0)).toBe(1);
    expect(quantile([1, 2, 3, 4, 5], 1)).toBe(5);
    expect(quantile([], 0.5)).toBeNaN();
  });
});

describe('summarizePersona', () => {
  const records = [
    fakeRecord(1),
    fakeRecord(2),
    fakeRecord(3),
    fakeRecord(6),
    fakeRecord(4, { status: 'dq', totalTime: null, gapToWinner: null, place: 6, busts: 3 }),
  ];
  const s = summarizePersona(records);

  it('counts places, wins, podiums and last places', () => {
    expect(s.n).toBe(5);
    expect(s.placeRate).toEqual([0.2, 0.2, 0.2, 0, 0, 0.4]);
    expect(s.winRate).toBe(0.2);
    expect(s.podiumRate).toBeCloseTo(0.6);
    expect(s.lastRate).toBe(0.4);
  });

  it('counts a DQ as not finishing, and never within 8 s', () => {
    expect(s.finishRate).toBe(0.8);
    expect(s.dqRate).toBe(0.2);
    // gaps (finishers): 0, .5, 1, 2.5 -> all within 8 s; the DQ is not.
    expect(s.within8Rate).toBe(0.8);
    expect(s.gapMedian).toBeCloseTo(0.75);
  });

  it('averages the player tallies', () => {
    expect(s.leadChangesMedian).toBe(2);
    expect(s.bustsMean).toBeCloseTo(0.6);
    expect(s.boostsPlayer).toBe(3);
    expect(s.cupsPlayer).toBe(1);
  });

  it('shares out the races the player does not win among the AI riders', () => {
    const rs = [
      fakeRecord(1),
      fakeRecord(2, {}, 0.5, 'diesel'),
      fakeRecord(2, {}, 0.5, 'diesel'),
      fakeRecord(3, {}, 0.5, 'feather'),
    ];
    const shares = summarizePersona(rs).aiWinShare;
    expect(shares['diesel']).toBeCloseTo(2 / 3);
    expect(shares['feather']).toBeCloseTo(1 / 3);
    expect(shares['rookie']).toBe(0);
    expect(shares['you']).toBeUndefined();
  });
});

describe('diagnostics', () => {
  it('averages time, effort seconds, Legs and places, and zones the lead changes', () => {
    const rs = [
      fakeRecord(2, { totalTime: 80, leadChangeS: [100, 500, 1200, 1700], legsSummit: 0.4 }),
      fakeRecord(4, { totalTime: 90, leadChangeS: [], legsSummit: 0.6, placeSummit: 5 }),
    ];
    const s = summarizePersona(rs);
    expect(s.timeMean).toBe(85);
    expect(s.boostSecMean).toBe(8);
    expect(s.legsSummitMean).toBeCloseTo(0.5);
    expect(s.legsLineMean).toBeCloseTo(0.3);
    expect(s.placeSummitMean).toBe(4);
    expect(s.leadZones).toEqual({ feed: 0.5, climb: 0.5, descent: 0.5, last400: 0.5 });
  });
});

describe('pooledFieldShares', () => {
  it('pools several personas before dividing', () => {
    const a = [fakeRecord(2, {}, 0.5, 'diesel')];
    const b = [fakeRecord(1), fakeRecord(2, {}, 0.5, 'limpet')];
    const shares = pooledFieldShares([a, b]);
    expect(shares['diesel']).toBeCloseTo(0.5);
    expect(shares['limpet']).toBeCloseTo(0.5);
  });
});

describe('summarizeScenario', () => {
  const base = [fakeRecord(2, { totalTime: 85 }), fakeRecord(2, { totalTime: 86 })];

  it('pairs by seed order: cost is the paired finish-time difference', () => {
    const scen = [fakeRecord(3, { totalTime: 88 }), fakeRecord(3, { totalTime: 87 })];
    const s = summarizeScenario(base, scen);
    expect(s.costMean).toBe(2);
    expect(s.costMedian).toBe(2);
    expect(s.podiumRate).toBe(1);
  });

  it('skips pairs where either side was disqualified', () => {
    const scen = [
      fakeRecord(6, { status: 'dq', totalTime: null, place: 6 }),
      fakeRecord(3, { totalTime: 90 }),
    ];
    const s = summarizeScenario(base, scen);
    expect(s.pairs).toBe(1);
    expect(s.costMean).toBe(4);
    expect(s.dqRate).toBe(0.5);
  });

  it('summarises drops: gap to the bunch and the share who got back', () => {
    const drop = (gap: number | null) =>
      fakeRecord(4, {
        drop: {
          time: 0,
          from: 0,
          playerS: 0,
          gapSeconds: 4,
          groupSize: 5,
          bunchGap: gap,
          refKind: 'own' as const,
          refSize: 4,
          backWithin: gap !== null && gap <= 1.5,
          recovered: gap !== null && gap <= 4,
          refThin: false,
        },
      });
    const s = summarizeScenario(base, [drop(0.5), drop(3)]);
    expect(s.drop!.backWithinRate).toBe(0.5);
    expect(s.drop!.recoveredRate).toBe(1);
    expect(s.drop!.refThinRaces).toBe(0);
    expect(s.drop!.gapMedian).toBe(1.75);
    expect(s.drop!.refSizeMean).toBe(4);
    expect(s.drop!.groupSizeMean).toBe(5);
    expect(s.drop!.aloneRate).toBe(0);
  });

  it('counts a thin reference (fewer than two valid finishers) as not recovered, and reports how many', () => {
    const drop = (recovered: boolean, refThin: boolean) =>
      fakeRecord(4, {
        drop: {
          time: 0,
          from: 0,
          playerS: 0,
          gapSeconds: 4,
          groupSize: 2,
          bunchGap: 0,
          refKind: 'own' as const,
          refSize: 1,
          backWithin: true,
          recovered,
          refThin,
        },
      });
    const s = summarizeScenario(base, [
      drop(true, false),
      drop(false, true),
      drop(false, false),
      drop(false, true),
    ]);
    expect(s.drop!.recoveredRate).toBe(0.25);
    expect(s.drop!.refThinRaces).toBe(2);
  });
});
