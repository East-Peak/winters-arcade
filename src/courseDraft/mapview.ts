/** Drawing helpers for the review sheet's route map: true-proportion projection and label placement. */

export interface Box {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

/**
 * Latitude and longitude to picture points: east right, north up, the longitude shortened by the
 * cosine of the latitude so a road keeps its shape, fitted inside `pad` on every side.
 */
export function projector(
  points: readonly { lat: number; lon: number }[],
  w: number,
  h: number,
  pad: number,
): (p: { lat: number; lon: number }) => { x: number; y: number } {
  const k = Math.cos(((points[0] as { lat: number }).lat * Math.PI) / 180);
  const xs = points.map((p) => p.lon * k);
  const ys = points.map((p) => -p.lat);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const scale = Math.min((w - 2 * pad) / (x1 - x0 || 1), (h - 2 * pad) / (y1 - y0 || 1));
  return (p) => ({ x: pad + (p.lon * k - x0) * scale, y: pad + (-p.lat - y0) * scale });
}

export interface Marker {
  readonly x: number;
  readonly y: number;
  readonly text: string;
}
export interface PlacedLabel {
  readonly x: number;
  readonly y: number;
  readonly text: string;
  readonly anchor: 'start' | 'end';
  /** Where the label text is drawn (its baseline). */
  readonly tx: number;
  readonly ty: number;
  readonly box: Box;
  /** A thin line from the marker to the label, when the label had to move off the marker's own line; else null. */
  readonly leader: {
    readonly x1: number;
    readonly y1: number;
    readonly x2: number;
    readonly y2: number;
  } | null;
}

/** Markers this close (px) share one label. */
const CLUSTER_PX = 14;
/** Pixels a label character takes at the sheet's label size. */
export const CHAR_W = 5.6;
const LABEL_H = 12;
const DOT = 5;
const GAP = 8;
/** A label that cannot sit beside its marker tries this much higher and lower, nearest first. */
const RISE_STEP = 6;
/** An arrow takes a square this far from its centre on each side. */
const ARROW_HALF = 9;

const hit = (a: Box, b: Box): boolean => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

/** A label box within this many px of the route line is "beside the road". */
const ROUTE_NEAR = 5;
/** Tries (nearest first) a beside-the-road label must beat; one try is one step of the search. */
const NEAR_ROUTE_COST = 6;

/** Points every 2 px or less along a polyline, so a box test needs no segment arithmetic. */
function densify(
  pts: readonly { readonly x: number; readonly y: number }[],
): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1] as { x: number; y: number };
    const b = pts[i] as { x: number; y: number };
    const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 2));
    for (let k = 0; k <= n; k++) {
      out.push({ x: a.x + ((b.x - a.x) * k) / n, y: a.y + ((b.y - a.y) * k) / n });
    }
  }
  return out;
}
const touches = (line: readonly { x: number; y: number }[], b: Box, margin: number): boolean =>
  line.some(
    (p) =>
      p.x >= b.x0 - margin && p.x <= b.x1 + margin && p.y >= b.y0 - margin && p.y <= b.y1 + margin,
  );

/**
 * One label per cluster of markers (texts joined with " · "), each placed beside its marker where
 * it overlaps no other label, no marker dot, no obstacle, and stays inside the picture.
 */
export function layoutLabels(
  markers: readonly Marker[],
  bounds: { readonly w: number; readonly h: number },
  obstacles: readonly Box[] = [],
  route: readonly { readonly x: number; readonly y: number }[] = [],
): PlacedLabel[] {
  const line = densify(route);
  const clusters: { x: number; y: number; texts: string[] }[] = [];
  for (const m of markers) {
    const near = clusters.find((c) => Math.hypot(c.x - m.x, c.y - m.y) <= CLUSTER_PX);
    if (!near) clusters.push({ x: m.x, y: m.y, texts: [m.text] });
    else if (!near.texts.includes(m.text)) near.texts.push(m.text);
  }
  const taken: Box[] = [
    ...obstacles,
    ...clusters.map((c) => ({ x0: c.x - DOT, y0: c.y - DOT, x1: c.x + DOT, y1: c.y + DOT })),
  ];
  return clusters.map((c) => {
    const text = c.texts.join(' · ');
    const width = text.length * CHAR_W;
    // Beside the dot first, then further up and down, right side before left.
    const tries: ['start' | 'end', number][] = [];
    for (let rise = 0; rise <= 200; rise += RISE_STEP) {
      for (const dy of rise === 0 ? [0] : [-rise, rise]) {
        tries.push(['start', dy], ['end', dy]);
      }
    }
    const candidate = (anchor: 'start' | 'end', dy: number): PlacedLabel => {
      const tx = anchor === 'start' ? c.x + GAP : c.x - GAP;
      const ty = c.y + dy + 4;
      const x0 = anchor === 'start' ? tx : tx - width;
      const box = { x0, y0: ty - LABEL_H + 2, x1: x0 + width, y1: ty + 2 };
      const leader =
        dy === 0
          ? null
          : {
              x1: c.x,
              y1: c.y,
              x2: Math.min(Math.max(c.x, box.x0), box.x1),
              y2: Math.min(Math.max(c.y, box.y0), box.y1),
            };
      return { x: c.x, y: c.y, text, anchor, tx, ty, box, leader };
    };
    const inside = (b: Box): boolean =>
      b.x0 >= 0 && b.x1 <= bounds.w && b.y0 >= 0 && b.y1 <= bounds.h;
    // Nearest to the marker wins, but a label beside the road costs more than one away from it.
    const cost = (l: PlacedLabel, order: number): number =>
      order + (touches(line, l.box, ROUTE_NEAR) ? NEAR_ROUTE_COST : 0);
    const chosen =
      tries
        .map(([a, dy], order) => ({ l: candidate(a, dy), order }))
        .filter(
          ({ l }) => inside(l.box) && !taken.some((t) => hit(l.box, t)) && !touches(line, l.box, 0),
        )
        .sort((a, b) => cost(a.l, a.order) - cost(b.l, b.order) || a.order - b.order)[0]?.l ??
      candidate('start', 0);
    taken.push(chosen.box);
    return chosen;
  });
}

/**
 * Where the direction arrows stand, in lap metres: one to a stretch of the lap, at its middle unless
 * a box in `avoid` (labels, marker dots, ticks) is there, then the nearest spot along the road
 * inside its own stretch that is clear. An arrow with no clear spot is left out, never laid on a label.
 */
export function placeArrows(
  count: number,
  lapM: number,
  at: (m: number) => { x: number; y: number },
  avoid: readonly Box[],
): number[] {
  const stretch = lapM / count;
  const step = stretch / 12;
  const clear = (m: number): boolean => {
    const { x, y } = at(m);
    const box = { x0: x - ARROW_HALF, y0: y - ARROW_HALF, x1: x + ARROW_HALF, y1: y + ARROW_HALF };
    return !avoid.some((a) => hit(box, a));
  };
  const placed: number[] = [];
  for (let k = 0; k < count; k++) {
    const middle = stretch * (k + 0.5);
    for (let j = 0; j <= 6; j++) {
      const found = (j === 0 ? [0] : [j, -j])
        .map((d) => middle + d * step)
        .find((m) => m >= 0 && m <= lapM && clear(m));
      if (found !== undefined) {
        placed.push(found);
        break;
      }
    }
  }
  return placed;
}
