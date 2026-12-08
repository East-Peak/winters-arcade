import { describe, expect, it } from 'vitest';
import { layoutLabels, projector, type Box } from './mapview';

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
