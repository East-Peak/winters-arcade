import type { StartConfig } from '../track/course';

/** Where the riders of a row sit across the lane, metres right of the yellow line, by how many ride abreast. */
const ACROSS: Readonly<Record<1 | 2 | 3, readonly number[]>> = {
  // One rider a row, left then right: the staggered file the six have always started in.
  1: [1.3, 2.3],
  2: [1.3, 2.3],
  3: [0.9, 1.8, 2.7],
};

type Start = Pick<StartConfig, 'leaderS' | 'rowGap'>;

const rowsOf = (count: number, across: number): number => Math.ceil(count / across);

/**
 * How many ride abreast on the start grid: as few as put the last row on the course, in front of
 * the line the lap starts from. A file up to eight riders, rows of two up to sixteen, then rows of three.
 */
export function gridAcross(count: number, start: Start): 1 | 2 | 3 {
  for (const across of [1, 2] as const) {
    if ((rowsOf(count, across) - 1) * start.rowGap <= start.leaderS) return across;
  }
  return 3;
}

/**
 * Where start slot `slot` (0 is the front) of a field of `count` sits: metres from the line and metres
 * right of the yellow line. Nobody starts behind the line: if rows of three still do not fit, the
 * rows close up.
 */
export function gridSpot(
  slot: number,
  count: number,
  start: Start,
  mega = false,
): { s: number; d: number } {
  const across = mega ? 8 : gridAcross(count, start);
  const lanes = across === 8 ? [-2.8, -2, -1.2, -0.4, 0.4, 1.2, 2, 2.8] : ACROSS[across];
  const rows = rowsOf(count, across);
  const gap = rows > 1 ? Math.min(start.rowGap, start.leaderS / (rows - 1)) : start.rowGap;
  return {
    s: start.leaderS - Math.floor(slot / across) * gap,
    d: lanes[slot % lanes.length] as number,
  };
}
