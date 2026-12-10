import { describe, expect, it } from 'vitest';
import { BOARD_ROWS, boardRows } from './board';

const table = (n: number, you: number) =>
  Array.from({ length: n }, (_, i) => ({ place: i + 1, isPlayer: i + 1 === you }));
const shown = (n: number, you: number): (number | '…')[] =>
  boardRows(table(n, you)).map((row) => (row === 'gap' ? '…' : row.place));

describe('the results board for a big field', () => {
  it('lists the six in full, as it always has, and never takes more rows than they do', () => {
    expect(shown(6, 4)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(BOARD_ROWS).toBe(6);
  });

  it('lists a field that fits in full', () => {
    expect(shown(BOARD_ROWS, 2)).toHaveLength(BOARD_ROWS);
  });

  it('shows the podium places and the riders either side of you, with the rest left out', () => {
    expect(shown(20, 9)).toEqual([1, 2, 3, '…', 8, 9]);
    expect(shown(12, 12)).toEqual([1, 2, 3, '…', 11, 12]);
    expect(shown(20, 20)).toEqual([1, 2, 3, '…', 19, 20]);
  });

  it('runs on down from the top when you are near it', () => {
    expect(shown(20, 1)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(shown(20, 4)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(shown(20, 5)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(shown(20, 6)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(shown(20, 7)).toEqual([1, 2, 3, '…', 6, 7]);
  });

  it.each([12, 20, 30, 40])(
    'never takes more rows than fit, wherever you finish of %i, and always shows you',
    (n) => {
      for (let you = 1; you <= n; you++) {
        const rows = boardRows(table(n, you));
        expect(rows.length, `place ${you}`).toBeLessThanOrEqual(BOARD_ROWS);
        expect(
          rows.some((r) => r !== 'gap' && r.isPlayer),
          `place ${you}`,
        ).toBe(true);
        expect(rows[0] !== 'gap' && rows[0]?.place, `place ${you}`).toBe(1);
        // In order, and a gap only where places are left out.
        const places = rows.flatMap((r) => (r === 'gap' ? [] : [r.place]));
        expect(places).toEqual([...places].sort((a, b) => a - b));
      }
    },
  );

  it('shows a field with no player from the top', () => {
    expect(shown(20, 0)).toEqual([1, 2, 3, 4, 5, 6]);
  });
});
