import { describe, expect, it } from 'vitest';
import type { SetPiece } from '../track/course';
import { WINTERS_COURSE } from '../track/courses/winters';
import { KITE_BEFORE_FINISH, placePieces, placeStock, type Placement } from './pieces';

const base: Placement = {
  lap: 6000,
  finish: 5985,
  feedEnd: 2600,
  kom: { at: 3400, label: 'KOM · CANTELOW' },
  mainFoot: 2600,
  corners: [],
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
      (WINTERS_COURSE.pieces.find((p) => p.kind === kind) as { at: number }).at;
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
    const list = cups();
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
    expect(skipped.join('\n')).toMatch(/pad-early.*no clear/);
  });

  it('has nothing to say when everything fits', () => {
    expect(placeStock(base).skipped).toEqual([]);
  });

  it('returns the same pieces as placePieces', () => {
    expect(placeStock(base).pieces).toEqual(placePieces(base));
  });
});
