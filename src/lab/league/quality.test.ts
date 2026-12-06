import { describe, expect, it } from 'vitest';
import { fakeRecord } from '../testRecords';
import { leagueTable, raceQuality, renderLeagueTable, type RaceQuality } from './quality';
import type { RaceTrace } from './trace';

const IDS = ['you', 'diesel', 'feather', 'metronome', 'limpet', 'rookie'];

function traceOf(over: Partial<RaceTrace> = {}): RaceTrace {
  return {
    line: 2000,
    ids: IDS,
    opening: 1,
    takes: [],
    km: { toGo: 1000, t: 40, behind: [0, 1.2, 2.5, 0.4, 9, 30] },
    moments: [],
    samples: [],
    firstAcross: 1,
    ...over,
  };
}

describe('the quality of one race', () => {
  it('counts the riders still in it at the last kilometre: within two seconds of the leader', () => {
    const q = raceQuality(fakeRecord(3), traceOf());
    // The leader, 0.4 s and 1.2 s: three. 2.5 s is out of it.
    expect(q.contenders).toBe(3);
  });

  it('says how far from the line the race was decided: where the winner took the lead for good', () => {
    const takes = [
      { t: 10, s: 300, rider: 0 },
      { t: 60, s: 1500, rider: 2 },
    ];
    expect(raceQuality(fakeRecord(3), traceOf({ takes, firstAcross: 2 })).decidedAt).toBe(500);
    // Led from the gun: decided the whole race out.
    expect(raceQuality(fakeRecord(3), traceOf({ takes: [], firstAcross: 1 })).decidedAt).toBe(2000);
    // First across was not the registered leader: it came past in the last half second.
    expect(raceQuality(fakeRecord(3), traceOf({ takes, firstAcross: 4 })).decidedAt).toBe(0);
    expect(raceQuality(fakeRecord(3), traceOf({ firstAcross: null })).decidedAt).toBeNull();
  });

  it('measures the finish: first to second, and first to third, in classified seconds', () => {
    const q = raceQuality(fakeRecord(2, {}, 0.4), traceOf());
    expect(q.winMargin).toBeCloseTo(0.4, 9);
    expect(q.podiumGap).toBeCloseTo(0.8, 9);
  });

  it('has no margin to a rider who was thrown out', () => {
    const base = fakeRecord(1);
    const places = base.places.map((p, i) =>
      i === 0 ? p : { ...p, totalTime: null, status: 'dq' as const },
    );
    const q = raceQuality({ ...base, places }, traceOf());
    expect(q.winMargin).toBeNull();
    expect(q.podiumGap).toBeNull();
  });

  it('splits the rider’s race into bunch, solo and off the back, as shares of the time measured', () => {
    const q = raceQuality(fakeRecord(3, { secBunch: 60, secSolo: 30, secOff: 10 }), traceOf());
    expect([q.bunch, q.solo, q.off]).toEqual([0.6, 0.3, 0.1]);
  });

  it('carries who rode, where they placed, the lead changes and the ref’s busts', () => {
    const record = fakeRecord(1, { persona: 'attacker', seed: 77, busts: 2 });
    const takes = [10, 20, 30, 40].map((t) => ({ t, s: t * 10, rider: t % 20 === 0 ? 1 : 0 }));
    expect(raceQuality(record, traceOf({ takes }))).toMatchObject({
      course: 'slice',
      style: 'attacker',
      seed: 77,
      field: 6,
      place: 1,
      dq: false,
      busts: 2,
      leadChanges: 4,
    });
    expect(raceQuality(fakeRecord(6, { status: 'dq' }), traceOf()).dq).toBe(true);
  });
});

describe('the league table', () => {
  const q = (over: Partial<RaceQuality>): RaceQuality => ({
    ...raceQuality(fakeRecord(3), traceOf()),
    ...over,
  });

  it('has one row per course and style, in the order they first appear', () => {
    const rows = leagueTable([
      q({ style: 'honest' }),
      q({ style: 'attacker' }),
      q({ style: 'honest', course: 'winters' }),
      q({ style: 'honest' }),
    ]);
    expect(rows.map((r) => `${r.course}/${r.style}/${r.races}`)).toEqual([
      'slice/honest/2',
      'slice/attacker/1',
      'winters/honest/1',
    ]);
  });

  it('turns the win rate into shares of a fair one: 1 is one rider’s share of the field', () => {
    const [row] = leagueTable([
      q({ place: 1 }),
      q({ place: 1 }),
      q({ place: 2 }),
      q({ place: 6, dq: true, busts: 3 }),
    ]);
    expect(row).toMatchObject({ races: 4, field: 6, winRate: 0.5, share: 3, podiumRate: 0.75 });
    expect(row!.meanPlace).toBe(2.5);
    expect(row!.dqRate).toBe(0.25);
    expect(row!.busts).toBe(0.75);
  });

  it('calls a race open when three or more riders were in it at the last kilometre', () => {
    const [row] = leagueTable([
      q({ contenders: 1 }),
      q({ contenders: 3 }),
      q({ contenders: 5 }),
      q({ contenders: 2 }),
    ]);
    expect(row!.openRate).toBe(0.5);
    expect(row!.contenders).toBe(2.75);
  });

  it('takes the middle race for the distances and gaps, leaving out what a race did not have', () => {
    const [row] = leagueTable([
      q({ decidedAt: 100, winMargin: 0.2, podiumGap: 1 }),
      q({ decidedAt: 300, winMargin: 0.6, podiumGap: null }),
      q({ decidedAt: 1900, winMargin: null, podiumGap: 3 }),
    ]);
    expect(row!.decidedAt).toBe(300);
    expect(row!.winMargin).toBeCloseTo(0.4, 9);
    expect(row!.podiumGap).toBe(2);
  });

  it('averages the lead changes and the rider’s time in each state', () => {
    const [row] = leagueTable([
      q({ leadChanges: 2, bunch: 0.8, solo: 0.2, off: 0 }),
      q({ leadChanges: 5, bunch: 0.4, solo: 0.2, off: 0.4 }),
    ]);
    expect(row!.leadChanges).toBe(3.5);
    expect(row!.bunch).toBeCloseTo(0.6, 9);
    expect(row!.solo).toBeCloseTo(0.2, 9);
    expect(row!.off).toBeCloseTo(0.2, 9);
  });

  it('prints as a table a person can read', () => {
    const text = renderLeagueTable(leagueTable([q({ style: 'honest' }), q({ style: 'attacker' })]));
    expect(text).toContain('share');
    expect(text).toContain('open %');
    expect(text).toMatch(/slice\s+attacker/);
  });
});
