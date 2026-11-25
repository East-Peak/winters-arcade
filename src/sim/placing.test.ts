import { describe, expect, it } from 'vitest';
import { rankFinishers, totalTime, type Finisher } from './placing';

const f = (
  id: string,
  finishTime: number | null,
  penaltySeconds = 0,
  disqualified = false,
): Finisher => ({ id, finishTime, penaltySeconds, disqualified });

describe('totalTime', () => {
  it('adds penalties to finish time', () => {
    expect(totalTime(f('a', 100, 5))).toBe(105);
  });
  it('is null for a DNF', () => {
    expect(totalTime(f('a', null, 5))).toBeNull();
  });
});

describe('rankFinishers', () => {
  it('orders by total time, so a penalty can cost the win', () => {
    const r = rankFinishers([f('fast-busted', 100, 5), f('clean', 103)]);
    expect(r.map((x) => [x.id, x.place, x.totalTime])).toEqual([
      ['clean', 1, 103],
      ['fast-busted', 2, 105],
    ]);
  });
  it('exact ties get consecutive places in input order', () => {
    const r = rankFinishers([f('a', 100), f('b', 100), f('c', 99)]);
    expect(r.map((x) => x.id)).toEqual(['c', 'a', 'b']);
    expect(r.map((x) => x.place)).toEqual([1, 2, 3]);
  });
  it('puts DNF after finishers and DQ last, with statuses and null times', () => {
    const r = rankFinishers([
      f('dq', 90, 0, true),
      f('dnf', null),
      f('ok', 120),
      f('dq-dnf', null, 0, true),
    ]);
    expect(r.map((x) => [x.id, x.place, x.status, x.totalTime])).toEqual([
      ['ok', 1, 'finished', 120],
      ['dnf', 2, 'dnf', null],
      ['dq', 3, 'dq', null],
      ['dq-dnf', 4, 'dq', null],
    ]);
  });
  it('handles empty input and does not mutate', () => {
    expect(rankFinishers([])).toEqual([]);
    const list = Object.freeze([Object.freeze(f('a', 1)), Object.freeze(f('b', 0))]);
    expect(rankFinishers(list)[0]?.id).toBe('b');
    expect(list[0]?.id).toBe('a');
  });
  it('non-finite finish time or penalty ranks as DNF, never finished', () => {
    const r = rankFinishers([f('nan', NaN), f('inf', Infinity), f('pen', 90, NaN), f('ok', 100)]);
    expect(r.map((x) => [x.id, x.status, x.totalTime])).toEqual([
      ['ok', 'finished', 100],
      ['nan', 'dnf', null],
      ['inf', 'dnf', null],
      ['pen', 'dnf', null],
    ]);
  });
  it('on equal total time, fewer penalty seconds places first, then input order', () => {
    const r = rankFinishers([f('busted', 95, 5), f('clean', 100, 0), f('clean2', 100, 0)]);
    expect(r.map((x) => x.id)).toEqual(['clean', 'clean2', 'busted']);
  });
});
