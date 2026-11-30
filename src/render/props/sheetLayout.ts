/** Shelf layout for the contact sheet (dev only, not imported by the game): pure, so it is tested without a browser. */

export interface Footprint {
  id: string;
  /** Extent along x and z, and the height. */
  w: number;
  d: number;
  h: number;
}

export interface Placed extends Footprint {
  /** Where the middle of the footprint goes. */
  x: number;
  z: number;
}

export interface Layout {
  items: Placed[];
  /** z of the front edge of each row's items, and the row's depth. */
  rows: { front: number; back: number; width: number }[];
  width: number;
  depth: number;
  height: number;
}

/** Room reserved in front of each row for the 7 m road strip and the reference figure. */
export const ROAD_GAP = 1.5;
export const ROAD_WIDTH = 7;
const GAP = 4;

/** Pack footprints into rows no wider than `rowWidth`, back to front along +z. */
export function packRows(items: readonly Footprint[], rowWidth: number, z0 = 0): Layout {
  const rows: Layout['rows'] = [];
  const placed: Placed[] = [];
  let cursor = 0;
  let rowItems: Footprint[] = [];
  let z = z0;
  const flush = (): void => {
    if (rowItems.length === 0) return;
    const depth = Math.max(...rowItems.map((i) => i.d));
    let x = 0;
    for (const item of rowItems) {
      placed.push({ ...item, x: x + item.w / 2, z: z + depth / 2 });
      x += item.w + GAP;
    }
    rows.push({ front: z + depth, back: z, width: x - GAP });
    z += depth + ROAD_GAP + ROAD_WIDTH + GAP;
    rowItems = [];
    cursor = 0;
  };
  for (const item of items) {
    if (cursor > 0 && cursor + item.w > rowWidth) flush();
    rowItems.push(item);
    cursor += item.w + GAP;
  }
  flush();
  const width = Math.max(0, ...rows.map((r) => r.width));
  const last = rows[rows.length - 1];
  return {
    items: placed,
    rows,
    width,
    depth: last ? last.front + ROAD_GAP + ROAD_WIDTH - z0 : 0,
    height: Math.max(0, ...items.map((i) => i.h)),
  };
}

/** The row width whose layout comes closest to a wide screen, judged by plan width against depth plus height. */
export function bestRowWidth(items: readonly Footprint[], aspect = 16 / 9): number {
  const widest = Math.max(...items.map((i) => i.w));
  const total = items.reduce((s, i) => s + i.w + GAP, 0);
  let best = total;
  let bestScore = Infinity;
  for (let w = widest; w <= total + widest; w += Math.max(1, widest / 4)) {
    const layout = packRows(items, w);
    const span = layout.depth + layout.height * 0.6;
    const score = Math.abs(layout.width / Math.max(span, 1) - aspect);
    if (score < bestScore) {
      bestScore = score;
      best = w;
    }
  }
  return best;
}
