import { describe, expect, it } from 'vitest';
import { layoutLabels, placeArrows, projector, type Box } from './mapview';

describe('projector', () => {
  it('keeps true proportions: a degree of longitude is shortened by the cosine of the latitude', () => {
    const points = [
      { lat: 60, lon: 10 },
      { lat: 60.001, lon: 10 }, // 111.2 m north
      { lat: 60, lon: 10.002 }, // 111.2 m east at 60N (0.002 degrees of longitude)
    ];
    const at = projector(points, 400, 400, 10);
    const o = at(points[0]!);
    const north = at(points[1]!);
    const east = at(points[2]!);
    expect(Math.hypot(north.x - o.x, north.y - o.y)).toBeCloseTo(
      Math.hypot(east.x - o.x, east.y - o.y),
      1,
    );
  });

  it('puts north up and fits inside the margins', () => {
    const points = [
      { lat: 37, lon: -122 },
      { lat: 37.01, lon: -121.99 },
    ];
    const at = projector(points, 640, 440, 24);
    expect(at(points[1]!).y).toBeLessThan(at(points[0]!).y);
    for (const p of points) {
      const { x, y } = at(p);
      expect(x).toBeGreaterThanOrEqual(24);
      expect(x).toBeLessThanOrEqual(640 - 24);
      expect(y).toBeGreaterThanOrEqual(24);
      expect(y).toBeLessThanOrEqual(440 - 24);
    }
  });
});

const hit = (a: Box, b: Box): boolean => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

describe('layoutLabels', () => {
  const bounds = { w: 640, h: 440 };

  it('gives markers a few pixels apart one stacked label', () => {
    const out = layoutLabels(
      [
        { x: 300, y: 200, text: 'Finish' },
        { x: 303, y: 201, text: 'KOM' },
        { x: 299, y: 198, text: 'Finish banner' },
      ],
      bounds,
    );
    expect(out).toHaveLength(1);
    expect(out[0]!.text).toBe('Finish · KOM · Finish banner');
  });

  it('keeps markers that are far apart separate', () => {
    expect(
      layoutLabels(
        [
          { x: 50, y: 50, text: 'A' },
          { x: 400, y: 300, text: 'B' },
        ],
        bounds,
      ),
    ).toHaveLength(2);
  });

  it('never overlaps two labels, a dot, or an obstacle, and stays inside the picture', () => {
    const markers = Array.from({ length: 14 }, (_, i) => ({
      x: 120 + (i % 5) * 22,
      y: 100 + Math.floor(i / 5) * 18 + (i % 2) * 5,
      text: `Marker number ${i + 1}`,
    }));
    const obstacle: Box = { x0: 130, y0: 90, x1: 200, y1: 110 };
    const out = layoutLabels(markers, bounds, [obstacle]);
    for (const [i, a] of out.entries()) {
      expect(hit(a.box, obstacle)).toBe(false);
      expect(a.box.x0).toBeGreaterThanOrEqual(0);
      expect(a.box.x1).toBeLessThanOrEqual(bounds.w);
      expect(a.box.y0).toBeGreaterThanOrEqual(0);
      expect(a.box.y1).toBeLessThanOrEqual(bounds.h);
      for (const b of out.slice(i + 1)) expect(hit(a.box, b.box)).toBe(false);
      for (const b of out) {
        const dot: Box = { x0: b.x - 4, y0: b.y - 4, x1: b.x + 4, y1: b.y + 4 };
        expect(hit(a.box, dot)).toBe(false);
      }
    }
  });

  it('puts a label at the right edge to the left of its marker', () => {
    const [l] = layoutLabels([{ x: 630, y: 200, text: 'Finish line here' }], bounds);
    expect(l!.anchor).toBe('end');
  });

  it('is the same every time', () => {
    const m = [
      { x: 10, y: 10, text: 'A' },
      { x: 20, y: 40, text: 'B' },
    ];
    expect(JSON.stringify(layoutLabels(m, bounds))).toBe(JSON.stringify(layoutLabels(m, bounds)));
  });
});

describe('layoutLabels leader lines', () => {
  const bounds = { w: 640, h: 440 };

  it('draws no leader for a label that sits beside its marker', () => {
    const [l] = layoutLabels([{ x: 300, y: 200, text: 'Feed' }], bounds);
    expect(l!.leader).toBeNull();
  });

  it('draws a thin leader from the marker to the label when the label had to move', () => {
    // The space right beside the dot, on both sides, is taken.
    const wall: Box[] = [
      { x0: 280, y0: 188, x1: 340, y1: 212 },
      { x0: 240, y0: 188, x1: 296, y1: 212 },
    ];
    const [l] = layoutLabels([{ x: 300, y: 200, text: 'Finish · Finish banner' }], bounds, wall);
    expect(l!.leader).not.toBeNull();
    const { x1, y1, x2, y2 } = l!.leader!;
    expect([x1, y1]).toEqual([300, 200]);
    // It ends on the label's box, not out in empty space.
    const b = l!.box;
    expect(x2).toBeGreaterThanOrEqual(b.x0 - 1);
    expect(x2).toBeLessThanOrEqual(b.x1 + 1);
    expect(y2).toBeGreaterThanOrEqual(b.y0 - 1);
    expect(y2).toBeLessThanOrEqual(b.y1 + 1);
  });

  it('keeps a moved label near its marker', () => {
    const wall: Box[] = [
      { x0: 280, y0: 188, x1: 340, y1: 212 },
      { x0: 240, y0: 188, x1: 296, y1: 212 },
    ];
    const [l] = layoutLabels([{ x: 300, y: 200, text: 'Finish · Finish banner' }], bounds, wall);
    expect(Math.abs(l!.ty - 4 - 200)).toBeLessThanOrEqual(30);
  });
});

describe('placeArrows', () => {
  // A straight road 1,000 px long, one pixel to the metre.
  const at = (m: number) => ({ x: m, y: 50 });
  const hit = (a: Box, b: Box): boolean => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
  const boxOf = (m: number): Box => ({ x0: m - 9, y0: 41, x1: m + 9, y1: 59 });

  it('spreads arrows evenly along the lap when nothing is in the way', () => {
    expect(placeArrows(4, 1000, at, [])).toEqual([125, 375, 625, 875]);
  });

  it('moves an arrow off a label, along the road, and never onto it', () => {
    const label: Box = { x0: 100, y0: 40, x1: 180, y1: 60 };
    const ms = placeArrows(4, 1000, at, [label]);
    expect(ms).toHaveLength(4);
    for (const m of ms) expect(hit(boxOf(m), label)).toBe(false);
    expect(ms[0]).not.toBe(125);
    expect(ms[0]).toBeLessThan(250);
  });

  it('drops an arrow rather than lay it on a label when its whole stretch is covered', () => {
    const wall: Box = { x0: 0, y0: 40, x1: 260, y1: 60 };
    const ms = placeArrows(4, 1000, at, [wall]);
    expect(ms).toHaveLength(3);
    for (const m of ms) expect(hit(boxOf(m), wall)).toBe(false);
  });

  it('is the same every time', () => {
    const label: Box = { x0: 100, y0: 40, x1: 180, y1: 60 };
    expect(placeArrows(4, 1000, at, [label])).toEqual(placeArrows(4, 1000, at, [label]));
  });
});

describe('layoutLabels and the route', () => {
  const bounds = { w: 640, h: 440 };
  const inBox = (b: Box, p: { x: number; y: number }): boolean =>
    p.x >= b.x0 && p.x <= b.x1 && p.y >= b.y0 && p.y <= b.y1;
  /** Points every 2 px along a polyline. */
  const dense = (pts: readonly { x: number; y: number }[]) =>
    pts.slice(1).flatMap((b, i) => {
      const a = pts[i]!;
      const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 2));
      return Array.from({ length: n + 1 }, (_, k) => ({
        x: a.x + ((b.x - a.x) * k) / n,
        y: a.y + ((b.y - a.y) * k) / n,
      }));
    });

  it('never lays a label across the route line', () => {
    const route = [
      { x: 100, y: 200 },
      { x: 560, y: 200 },
    ];
    const [l] = layoutLabels(
      [{ x: 300, y: 200, text: 'Finish · Finish banner' }],
      bounds,
      [],
      route,
    );
    for (const p of dense(route)) expect(inBox(l!.box, p)).toBe(false);
    expect(l!.leader).not.toBeNull();
    expect(Math.abs(l!.ty - 204)).toBeLessThanOrEqual(30);
  });

  it('prefers the side of its marker away from the road', () => {
    // The road leaves the marker up and to the right; the right-hand label would sit beside it.
    const route = [
      { x: 300, y: 200 },
      { x: 400, y: 100 },
    ];
    const [l] = layoutLabels([{ x: 300, y: 200, text: 'Briones Dam' }], bounds, [], route);
    expect(l!.anchor).toBe('end');
    for (const p of dense(route)) expect(inBox(l!.box, p)).toBe(false);
  });

  it('is unchanged with no route given', () => {
    const [l] = layoutLabels([{ x: 300, y: 200, text: 'Feed' }], bounds);
    expect(l!.anchor).toBe('start');
    expect(l!.leader).toBeNull();
  });
});
