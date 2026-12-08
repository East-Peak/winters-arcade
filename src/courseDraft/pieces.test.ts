import { describe, expect, it } from 'vitest';
import type { SetPiece } from '../track/course';
import { courseDefinition } from '../track/courses';

const wintersCourse = courseDefinition('winters');
import { KITE_BEFORE_FINISH, pieceLabel, placePieces, placeStock, type Placement } from './pieces';

const base: Placement = {
  lap: 6000,
  finish: 5985,
  feedEnd: 2600,
  kom: { at: 3400, label: 'KOM · CANTELOW' },
  mainFoot: 2600,
  corners: [],
  stretches: [
    [0, 2000],
    [4300, 6000],
  ],
};
const of = (kind: SetPiece['kind'], input: Placement = base) =>
  placePieces(input).filter((p) => p.kind === kind);

describe('the fixed pieces', () => {
  it('puts the finish at its place and the kite as far out as Winters does', () => {
    expect(of('finish')).toMatchObject([{ id: 'finish', at: 5985 }]);
    expect(of('kite')).toMatchObject([{ id: 'kite', at: 5985 - KITE_BEFORE_FINISH }]);
    expect(KITE_BEFORE_FINISH).toBe(400);
  });

  it('shows the kite is the same distance out on Winters', () => {
    const at = (kind: string) =>
      (wintersCourse.pieces.find((p) => p.kind === kind) as { at: number }).at;
    expect(at('finish') - at('kite')).toBe(KITE_BEFORE_FINISH);
  });

  it('ends the feed zone at the foot of the climb, 300 m long with the hand-up in the middle', () => {
    expect(of('feed')).toMatchObject([{ id: 'feed', start: 2300, handUp: 2450, end: 2600 }]);
  });

  it('puts the KOM at the top of the main climb with its label', () => {
    expect(of('kom')).toMatchObject([{ id: 'summit', at: 3400, label: 'KOM · CANTELOW' }]);
  });
});

describe('pads', () => {
  const pads = (input: Placement = base) =>
    of('pad', input) as { id: string; from: number; to: number }[];

  it('lays one early on the opening road, 100 m long', () => {
    expect(pads()).toContainEqual({ kind: 'pad', id: 'pad-early', from: 450, to: 550 });
  });

  it('lays one past the feed, at the foot of the main climb, as Winters does', () => {
    expect(pads()).toContainEqual({ kind: 'pad', id: 'pad-climb', from: 2640, to: 2740 });
  });

  it('lets the climb pad stand among corners on a climb, where a corner comes every 40 to 160 m', () => {
    const corners = Array.from({ length: 17 }, (_, i) => 2600 + i * 50);
    const crowded = { ...base, corners };
    expect(pads(crowded).map((p) => p.id)).not.toContain('pad-climb');
    expect(pads({ ...crowded, climbs: [[2600, 3400]] })).toContainEqual({
      kind: 'pad',
      id: 'pad-climb',
      from: 2640,
      to: 2740,
    });
  });

  it('keeps the corner clearance away from a climb, even when a climb is given', () => {
    const list = pads({ ...base, corners: [480], climbs: [[2600, 3400]] });
    const early = list.find((p) => p.id === 'pad-early')!;
    expect(early.from).toBeGreaterThan(480 + 30 - 100);
    expect(early.from).not.toBe(450);
  });

  it('puts the climb pad on a finish climb, after the kite that stands in the approach', () => {
    // The finish stands on the climb's top (foot 2600, finish 2790): the kite is 400 m before it.
    const finishClimb = {
      ...base,
      lap: 3200,
      finish: 2790,
      kom: { at: 2300, label: 'K' },
      climbs: [[2600, 2790]] as [number, number][],
      stretches: [[0, 2000]] as [number, number][],
    };
    const climb = pads(finishClimb).find((p) => p.id === 'pad-climb')!;
    expect(climb).toMatchObject({ from: 2640, to: 2740 });
    expect(climb.to).toBeLessThan(2790);
  });

  it('then stands them at a set spacing, not within 600 m of another', () => {
    const list = pads({ ...base, mainFoot: 2600, feedEnd: 2600 });
    expect(list.map((p) => p.id)).toEqual(['pad-early', 'pad-climb', 'pad-2']);
    expect(list[2]!.from).toBe(4450);
    list.slice(1).forEach((p, i) => expect(p.from - list[i]!.from).toBeGreaterThanOrEqual(600));
  });

  it('keep clear of corners, moving on down the road when they must', () => {
    const list = pads({ ...base, corners: [480] });
    const early = list.find((p) => p.id === 'pad-early')!;
    expect(early.from).toBeGreaterThanOrEqual(510);
    for (const p of list)
      for (const c of [480]) expect(c <= p.from - 30 || c >= p.to + 30).toBe(true);
  });

  it('keep off the feed zone and out of the run to the line', () => {
    for (const p of pads({ ...base, feedEnd: 2300 })) {
      expect(p.to < 2000 - 40 || p.from > 2300 + 40).toBe(true);
      expect(p.to).toBeLessThanOrEqual(5585);
    }
  });

  it('never let two pads touch', () => {
    const list = pads();
    list.slice(1).forEach((p, i) => expect(p.from - list[i]!.to).toBeGreaterThanOrEqual(50));
  });
});

describe('cups', () => {
  const cups = (input: Placement = base) =>
    of('cup', input) as { at: number; d: number; id: string }[];

  it('stand every 600 m from 260 and alternate between the yellow line and the outside edge', () => {
    const list = cups({ ...base, stretches: [] });
    expect(list[0]).toMatchObject({ id: 'cup-1', at: 260, d: 2.8 });
    expect(list[1]).toMatchObject({ id: 'cup-2', at: 860, d: 0.3 });
  });

  it('keep clear of the feed zone, pads, the KOM, the kite and the finish', () => {
    for (const c of cups()) {
      expect(c.at < 2260 || c.at > 2640).toBe(true);
      expect(Math.abs(c.at - 3400)).toBeGreaterThanOrEqual(60);
      expect(Math.abs(c.at - 5585)).toBeGreaterThanOrEqual(60);
      expect(Math.abs(c.at - 5985)).toBeGreaterThanOrEqual(100);
      for (const p of of('pad') as { from: number; to: number }[]) {
        expect(c.at < p.from - 60 || c.at > p.to + 60).toBe(true);
      }
    }
  });

  it('keep forty metres from a corner, moving on down the road when they must', () => {
    const list = cups({ ...base, corners: [870] });
    expect(list[1]!.at).toBeGreaterThanOrEqual(910);
    for (const c of list) expect(Math.abs(c.at - 870)).toBeGreaterThanOrEqual(40);
  });
});

describe('the set', () => {
  it('has unique ids and lies within the lap', () => {
    const all = placePieces({ ...base, corners: [1000, 4800] });
    expect(new Set(all.map((p) => p.id)).size).toBe(all.length);
    for (const p of all) {
      const marks = p.kind === 'feed' ? [p.start, p.end] : 'from' in p ? [p.from, p.to] : [p.at];
      for (const m of marks) expect(m >= 0 && m <= base.lap).toBe(true);
    }
  });

  it('is the same every time and sorted along the lap', () => {
    const a = placePieces({ ...base, corners: [1000] });
    expect(JSON.stringify(a)).toBe(JSON.stringify(placePieces({ ...base, corners: [1000] })));
    const pos = a.map((p) => (p.kind === 'feed' ? p.start : 'from' in p ? p.from : p.at));
    expect(pos).toEqual([...pos].sort((x, y) => x - y));
  });
});

describe('placeStock', () => {
  it('says which pieces the rules could not place', () => {
    // A corner every 100 m leaves no clear stretch for a pad within reach.
    const corners = Array.from({ length: 60 }, (_, i) => i * 100);
    const { skipped } = placeStock({ ...base, corners });
    expect(skipped.join('\n')).toMatch(/Early pad.*no clear/);
    expect(skipped.join('\n')).not.toMatch(/pad-early/);
  });

  it('has nothing to say when everything fits', () => {
    expect(placeStock(base).skipped).toEqual([]);
  });

  it('returns the same pieces as placePieces', () => {
    expect(placeStock(base).pieces).toEqual(placePieces(base));
  });
});

describe('primes', () => {
  const primes = (input: Placement = base) => of('prime', input) as { id: string; at: number }[];

  it('puts two per lap, in the middle of the two longest rolling stretches', () => {
    expect(primes()).toEqual([
      { kind: 'prime', id: 'prime-1', at: 1000 },
      { kind: 'prime', id: 'prime-2', at: 5150 },
    ]);
  });

  it('takes the longest stretches, not the first two', () => {
    const list = primes({
      ...base,
      stretches: [
        [0, 200],
        [300, 1500],
        [3500, 3700],
        [4300, 6000],
      ],
    });
    expect(list.map((p) => p.at)).toEqual([900, 5150]);
  });

  it('keeps 400 m from the feed zone, the KOM and the finish, moving along the stretch when it must', () => {
    const list = primes({
      ...base,
      stretches: [
        [0, 2900],
        [4300, 6400],
      ],
      finish: 5985,
    });
    for (const p of list) {
      expect(p.at <= 2300 - 400 || p.at >= 2600 + 400).toBe(true);
      expect(Math.abs(p.at - 3400)).toBeGreaterThanOrEqual(400);
      expect(Math.abs(p.at - 5985)).toBeGreaterThanOrEqual(400);
    }
    expect(list).toHaveLength(2);
  });

  it('falls to the next stretch when none of a long one is clear, and says so when it cannot place two', () => {
    const { pieces, skipped } = placeStock({ ...base, stretches: [[2000, 2900]] });
    expect(pieces.filter((p) => p.kind === 'prime')).toHaveLength(0);
    expect(skipped.join('\n')).toMatch(/prime/);
  });

  it('is kept clear of by cups (150 m) and pads (60 m)', () => {
    const all = placePieces(base);
    const at = (p: SetPiece) => (p.kind === 'pad' ? [p.from, p.to] : [(p as { at: number }).at]);
    for (const prime of primes()) {
      for (const c of all.filter((p) => p.kind === 'cup')) {
        expect(Math.abs((c as { at: number }).at - prime.at)).toBeGreaterThanOrEqual(150);
      }
      for (const pad of all.filter((p) => p.kind === 'pad')) {
        const [a, b] = at(pad) as [number, number];
        expect(prime.at <= a - 60 || prime.at >= b + 60).toBe(true);
      }
    }
  });
});

describe('pieceLabel', () => {
  it('names a piece for a person, not by its id', () => {
    expect(pieceLabel({ kind: 'pad', id: 'pad-climb', from: 0, to: 100 })).toBe('Climb pad');
    expect(pieceLabel({ kind: 'pad', id: 'pad-early', from: 0, to: 100 })).toBe('Early pad');
    expect(pieceLabel({ kind: 'pad', id: 'pad-2', from: 0, to: 100 })).toBe('Pad 2');
    expect(pieceLabel({ kind: 'cup', id: 'cup-flats-1', at: 0, d: 1 })).toBe('Cup flats 1');
    expect(pieceLabel({ kind: 'prime', id: 'prime-1', at: 0 })).toBe('Prime 1');
    expect(pieceLabel({ kind: 'feed', id: 'feed', start: 0, handUp: 1, end: 2 })).toBe('Feed zone');
    expect(pieceLabel({ kind: 'kom', id: 'summit', at: 0, label: 'K' })).toBe('KOM');
    expect(pieceLabel({ kind: 'finish', id: 'finish', at: 0 })).toBe('Finish');
    expect(pieceLabel({ kind: 'kite', id: 'kite', at: 0 })).toBe('Kite');
  });
});
