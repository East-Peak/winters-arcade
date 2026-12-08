import { describe, expect, it } from 'vitest';
import type { SetPiece } from '../track/course';
import type { Override } from './source';
import { applyOverrides } from './overrides';

const pieces: SetPiece[] = [
  { kind: 'cup', id: 'cup-1', at: 260, d: 2.8 },
  { kind: 'pad', id: 'pad-early', from: 450, to: 550 },
  { kind: 'feed', id: 'feed', start: 2300, handUp: 2450, end: 2600 },
  { kind: 'finish', id: 'finish', at: 5985 },
];
const anchors: Record<string, number> = { 'landmark:dam': 1000, 'climb:x:summit': 3400 };
const gameAt = (name: string): number => {
  const v = anchors[name];
  if (v === undefined) throw new RangeError(`unknown anchor "${name}"`);
  return v;
};
const run = (...o: Override[]) => applyOverrides(pieces, o, gameAt);

describe('applyOverrides', () => {
  it('changes nothing when there are none', () => {
    expect(run()).toEqual(pieces);
  });

  it('places a new cup at a named feature plus an offset', () => {
    const out = run({
      op: 'place',
      piece: { kind: 'cup', id: 'cup-dam', d: 1.2 },
      anchor: 'landmark:dam',
      offset: -50,
      note: 'n',
    });
    expect(out).toContainEqual({ kind: 'cup', id: 'cup-dam', at: 950, d: 1.2 });
  });

  it('places a prime', () => {
    const out = run({
      op: 'place',
      piece: { kind: 'prime', id: 'prime-1' },
      anchor: 'climb:x:summit',
      note: 'n',
    });
    expect(out).toContainEqual({ kind: 'prime', id: 'prime-1', at: 3400 });
  });

  it('moves a cup', () => {
    expect(
      run({ op: 'move', id: 'cup-1', anchor: 'landmark:dam', offset: 10, note: 'n' }),
    ).toContainEqual({ kind: 'cup', id: 'cup-1', at: 1010, d: 2.8 });
  });

  it('moves a pad whole, keeping its length, so its start lands on the anchor', () => {
    expect(run({ op: 'move', id: 'pad-early', anchor: 'landmark:dam', note: 'n' })).toContainEqual({
      kind: 'pad',
      id: 'pad-early',
      from: 1000,
      to: 1100,
    });
  });

  it('moves a feed zone whole, hand-up and all, to end at the anchor', () => {
    expect(run({ op: 'move', id: 'feed', anchor: 'climb:x:summit', note: 'n' })).toContainEqual({
      kind: 'feed',
      id: 'feed',
      start: 3100,
      handUp: 3250,
      end: 3400,
    });
  });

  it('removes a piece', () => {
    expect(run({ op: 'remove', id: 'cup-1', note: 'n' }).map((p) => p.id)).not.toContain('cup-1');
  });

  it('fails loudly on a missing anchor', () => {
    expect(() => run({ op: 'move', id: 'cup-1', anchor: 'climb:gone:foot', note: 'n' })).toThrow(
      /climb:gone:foot/,
    );
  });

  it('fails loudly on a piece that is not there, and on an id used twice', () => {
    expect(() => run({ op: 'remove', id: 'nope', note: 'n' })).toThrow(/nope/);
    expect(() =>
      run({ op: 'place', piece: { kind: 'cup', id: 'cup-1' }, anchor: 'landmark:dam', note: 'n' }),
    ).toThrow(/cup-1/);
  });

  it('does not change the pieces it was given', () => {
    const before = JSON.stringify(pieces);
    run({ op: 'remove', id: 'cup-1', note: 'n' });
    expect(JSON.stringify(pieces)).toBe(before);
  });
});
