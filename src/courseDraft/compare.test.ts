import { describe, expect, it } from 'vitest';
import type { SetPiece } from '../track/course';
import type { SectorConfig } from '../track/types';
import { compareToShipped, matchPieces } from './compare';

const sec = (
  name: string,
  gameStart: number,
  gameEnd: number,
  over: Partial<SectorConfig> = {},
): SectorConfig => ({
  name,
  gameStart,
  gameEnd,
  realStartM: gameStart * 7,
  realEndM: gameEnd * 7,
  turnScale: 1,
  maxCurvature: 1 / 60,
  gradeScale: 1.5,
  maxGrade: 0.06,
  musicLift: 0,
  ...over,
});

describe('matchPieces', () => {
  const shipped: SetPiece[] = [
    { kind: 'cup', id: 'a', at: 100, d: 1 },
    { kind: 'cup', id: 'b', at: 900, d: 1 },
    { kind: 'prime', id: 'p', at: 500 },
  ];
  const draft: SetPiece[] = [
    { kind: 'cup', id: 'x', at: 130, d: 1 },
    { kind: 'cup', id: 'y', at: 2000, d: 1 },
  ];

  it('pairs each shipped piece with the nearest draft piece of its kind', () => {
    const m = matchPieces(shipped, draft, 150);
    expect(m.pairs).toEqual([{ shipped: shipped[0], draft: draft[0], delta: 30 }]);
  });

  it('lists what ships and the draft lacks, and what the draft adds', () => {
    const m = matchPieces(shipped, draft, 150);
    expect(m.missing.map((p) => p.id)).toEqual(['b', 'p']);
    expect(m.extra.map((p) => p.id)).toEqual(['y']);
  });
});

describe('compareToShipped', () => {
  const shipped = {
    sectors: [sec('a', 0, 300), sec('b', 300, 900)],
    pieces: [{ kind: 'finish', id: 'finish', at: 880 } as SetPiece],
  };
  const draft = {
    sectors: [sec('a', 0, 300), sec('b', 300, 800, { gradeScale: 3.2 })],
    pieces: [{ kind: 'finish', id: 'finish', at: 790 } as SetPiece],
  };
  const md = compareToShipped({
    title: 'Winters',
    draft,
    shipped,
    notes: [{ about: 'b', verdict: 'rule', note: 'Fix the density.' }],
  });

  it('says how far each sector is off in length, and what scale differs', () => {
    expect(md).toContain(
      '| b | 300 to 800 | 300 to 900 | 500 | 600 | -100 | gradeScale 3.2 against 1.5 |',
    );
    expect(md).toContain('| a | 0 to 300 | 0 to 300 | 300 | 300 | 0 | same |');
  });

  it('gives the lap lengths and the piece differences', () => {
    expect(md).toContain('Lap length: draft 800 game metres, ships 900.');
    expect(md).toContain('| finish | finish | 880 | 790 | -90 |');
  });

  it('carries the reading of each difference, with its verdict', () => {
    expect(md).toContain('| b | rule | Fix the density. |');
  });
});
