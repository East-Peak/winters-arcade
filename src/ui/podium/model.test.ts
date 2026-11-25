import { describe, expect, it } from 'vitest';
import type { Result } from '../../game/race';
import { EXPENSES, formatMoney, formatSigned, ledgerFor, podiumSlots, prizeFor } from './model';

function result(place: number, over: Partial<Result> = {}): Result {
  return {
    id: `r${place}`,
    name: `Rider ${place}`,
    isPlayer: false,
    place,
    totalTime: 80 + place,
    penaltySeconds: 0,
    status: 'finished',
    ...over,
  };
}

describe('prizeFor', () => {
  it('maps places 1 to 6 to their prizes', () => {
    expect(prizeFor(1)).toMatchObject({ kind: 'check', cash: 20 });
    expect(prizeFor(1).name).toBe('A novelty check');
    expect(prizeFor(2)).toMatchObject({ kind: 'socks', cash: 0 });
    expect(prizeFor(3)).toMatchObject({ kind: 'walnuts', cash: 0 });
    expect(prizeFor(4).kind).toBe('sock');
    expect(prizeFor(5).kind).toBe('sock');
    expect(prizeFor(6).kind).toBe('nothing');
  });

  it('falls back to the last rule beyond 6th, and to the first below 1', () => {
    expect(prizeFor(7)).toBe(prizeFor(6));
    expect(prizeFor(40)).toBe(prizeFor(6));
    expect(prizeFor(0)).toBe(prizeFor(1));
  });

  it('writes the 6th place line straight', () => {
    expect(prizeFor(6).caption).toBe('6TH: the satisfaction of finishing.');
  });
});

describe('money', () => {
  it('uses thousands separators', () => {
    expect(formatMoney(9400)).toBe('$9,400');
    expect(formatMoney(86)).toBe('$86');
    expect(formatMoney(1234567)).toBe('$1,234,567');
  });

  it('signs with a real minus sign and a plus', () => {
    expect(formatSigned(-11662)).toBe('−$11,662');
    expect(formatSigned(20)).toBe('+$20');
    expect(formatSigned(0)).toBe('$0');
  });
});

describe('ledgerFor', () => {
  it('prints five expense lines, the prize, and a net', () => {
    const l = ledgerFor(2);
    expect(l.lines.map((x) => x.label)).toEqual([
      'Bike',
      'Wheels',
      'Gas',
      'Entry',
      'Coffee',
      'Prize',
    ]);
    expect(l.lines.slice(0, 5).map((x) => x.value)).toEqual([
      '$9,400',
      '$2,100',
      '$86',
      '$62',
      '$14',
    ]);
  });

  it('computes the net from the expense table', () => {
    const spent = EXPENSES.reduce((n, e) => n + e.amount, 0);
    expect(spent).toBe(11662);
    expect(ledgerFor(2).net).toBe(-spent);
  });

  it('lets a cash prize reduce the loss, and non-cash prizes not', () => {
    const first = ledgerFor(1);
    expect(first.lines[5]).toEqual({ label: 'Prize', value: '+$20' });
    expect(first.net).toBe(-11642);
    expect(first.netText).toBe('−$11,642');
    for (const place of [2, 3, 4, 5, 6]) {
      expect(ledgerFor(place).net).toBe(-11662);
      expect(ledgerFor(place).netText).toBe('−$11,662');
    }
  });

  it('names the non-cash prize on its line', () => {
    expect(ledgerFor(2).lines[5]?.value).toBe('Pair of socks');
    expect(ledgerFor(3).lines[5]?.value).toBe('Walnuts');
    expect(ledgerFor(4).lines[5]?.value).toBe('One sock');
    expect(ledgerFor(6).lines[5]?.value).toBe('Satisfaction');
  });
});

describe('podiumSlots', () => {
  const six = [1, 2, 3, 4, 5, 6].map((p) => result(p));

  it('stands 2nd left, 1st centre, 3rd right', () => {
    const slots = podiumSlots(six);
    expect(slots.map((s) => s.place)).toEqual([2, 1, 3]);
    expect(slots.map((s) => s.rider?.id)).toEqual(['r2', 'r1', 'r3']);
  });

  it('orders by place even if the results arrive shuffled', () => {
    const slots = podiumSlots([six[2]!, six[0]!, six[1]!]);
    expect(slots.map((s) => s.rider?.id)).toEqual(['r2', 'r1', 'r3']);
  });

  it('leaves boxes empty when fewer than three finished', () => {
    const slots = podiumSlots([
      result(1),
      result(2),
      result(3, { status: 'dnf', totalTime: null }),
      result(4, { status: 'dq', totalTime: null }),
    ]);
    expect(slots.map((s) => s.place)).toEqual([2, 1, 3]);
    expect(slots.map((s) => s.rider?.id ?? null)).toEqual(['r2', 'r1', null]);
  });

  it('copes with no finishers at all', () => {
    expect(podiumSlots([]).map((s) => s.rider)).toEqual([null, null, null]);
  });
});
