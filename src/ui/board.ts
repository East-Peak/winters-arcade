/**
 * The most rows the results board shows: the six's own six. That is what the results screen is laid
 * out for on a phone held on its side (a seventh row pushes the disqualified screen off the bottom).
 */
export const BOARD_ROWS = 6;

interface Placed {
  readonly place: number;
  readonly isPlayer: boolean;
}

/**
 * The rows of the results board, top to bottom. A field that fits is listed in full (the six always
 * are). A bigger one keeps what the player looks for: their own row, the podium places, the rider
 * ahead of them and the one behind, then on down from fourth, each while there is room; `'gap'` stands where places are
 * left out, and counts as a row.
 */
export function boardRows<T extends Placed>(results: readonly T[]): (T | 'gap')[] {
  if (results.length <= BOARD_ROWS) return [...results];
  const you = results.findIndex((r) => r.isPlayer);
  const wanted = [you, 0, 1, 2, you - 1, you + 1, ...results.map((_, i) => i)].filter(
    (i) => i >= 0 && i < results.length,
  );
  const layout = (kept: ReadonlySet<number>): (T | 'gap')[] => {
    const rows: (T | 'gap')[] = [];
    let last = -1;
    for (const i of [...kept].sort((a, b) => a - b)) {
      if (last >= 0 && i > last + 1) rows.push('gap');
      rows.push(results[i] as T);
      last = i;
    }
    return rows;
  };
  const kept = new Set<number>();
  for (const i of wanted) {
    if (kept.has(i)) continue;
    kept.add(i);
    if (layout(kept).length > BOARD_ROWS) kept.delete(i);
  }
  return layout(kept);
}
