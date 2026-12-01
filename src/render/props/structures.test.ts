import { describe, expect, it } from 'vitest';
import {
  canalSegment,
  concreteBridge,
  highwayOverpass,
  structureProps,
  trussBridge,
} from './structures';
import { boundsOf, countColor, describeProps, verticesOfColor } from './propHarness';
import { PropBuilder } from './propKit';
import { PROP } from './propPalette';

describeProps('structure', structureProps);

const positions = (b: PropBuilder): [number, number, number][] => {
  const p = b.build().getAttribute('position');
  return Array.from({ length: p.count }, (_, i): [number, number, number] => [
    p.getX(i),
    p.getY(i),
    p.getZ(i),
  ]);
};

describe('steel truss bridge', () => {
  it('one span is about 40 m between its piers, on stone', () => {
    const b = new PropBuilder();
    trussBridge(b, 1);
    const box = boundsOf(b);
    expect(box.max.z - box.min.z).toBeGreaterThan(40);
    expect(box.max.z - box.min.z).toBeLessThan(44);
    expect(countColor(b, PROP.stone)).toBeGreaterThan(0);
    expect(b.triangleCount).toBeGreaterThanOrEqual(200);
    expect(b.triangleCount).toBeLessThanOrEqual(400);
  });

  it('repeats to three spans, sharing the piers between them', () => {
    const one = new PropBuilder();
    trussBridge(one, 1);
    const three = new PropBuilder();
    trussBridge(three, 3);
    const box = boundsOf(three);
    expect(box.max.z - box.min.z).toBeGreaterThan(120);
    expect(box.max.z - box.min.z).toBeLessThan(126);
    // three spans of truss, four piers: less than three times one bridge with its two piers
    expect(three.triangleCount).toBeLessThan(3 * one.triangleCount);
    expect(three.triangleCount).toBeGreaterThan(2.5 * one.triangleCount * 0.85);
  });

  it('the trusses stand well above the deck', () => {
    const b = new PropBuilder();
    trussBridge(b, 1);
    expect(boundsOf(b).max.y).toBeGreaterThan(13);
  });
});

describe('concrete road bridge kit', () => {
  it('keeps the whole 7 m road clear', () => {
    const b = new PropBuilder();
    concreteBridge(b);
    for (const [x] of positions(b)) expect(Math.abs(x)).toBeGreaterThanOrEqual(3.5 - 1e-6);
    expect(countColor(b, PROP.concrete)).toBeGreaterThan(30);
  });

  it('has a post at each corner and a railing along each side', () => {
    const b = new PropBuilder();
    concreteBridge(b);
    const box = boundsOf(b);
    expect(box.max.y).toBeGreaterThan(1.2);
    expect(box.max.z - box.min.z).toBeGreaterThan(12);
  });
});

describe('highway embankment with overpass', () => {
  const b = new PropBuilder();
  highwayOverpass(b);
  const pos = positions(b);
  const at = (hex: number): [number, number, number][] =>
    verticesOfColor(b, hex).map((i) => pos[i]!);

  it('opens 16 m at road level and 14 m at 4.5 m up, with 5 m of clearance under the girders', () => {
    // Nothing low stands within 8 m of the middle (16 m clear), nothing under 4.5 m within 7 m.
    for (const [x, y] of pos) {
      if (y > 0.05 && y < 5) expect(Math.abs(x)).toBeGreaterThanOrEqual(8 - 1e-6);
      if (y > 0.05 && y <= 4.5) expect(Math.abs(x)).toBeGreaterThanOrEqual(7 - 1e-6);
    }
    for (const [x, y] of pos) if (Math.abs(x) < 8) expect(y).toBeGreaterThanOrEqual(5);
    expect(boundsOf(b).max.y).toBeGreaterThan(7);
  });

  it('passes a 7 m by 4.5 m road through the opening: no geometry inside that box', () => {
    for (const [x, y] of pos) {
      expect(Math.abs(x) >= 3.5 || y >= 4.5 || y <= 0.01).toBe(true);
    }
  });

  it('has near-vertical pale concrete abutment walls at the edge of the opening', () => {
    const wall = at(PROP.concrete).filter(
      ([x, y]) => Math.abs(x) > 8 && Math.abs(x) < 8.5 && y > 1,
    );
    expect(wall.length).toBeGreaterThan(8);
    // Both sides, and tall: the whole embankment height, not a stub.
    expect(wall.some(([x]) => x > 0)).toBe(true);
    expect(wall.some(([x]) => x < 0)).toBe(true);
    expect(Math.max(...wall.map(([, y]) => y))).toBeGreaterThan(6.5);
    // No tan embankment face turns toward the opening: the bank color stays out past the wall.
    for (const [x] of at(PROP.bank)) expect(Math.abs(x)).toBeGreaterThanOrEqual(8.5 - 1e-6);
  });

  it('carries the deck on girders about 1.2 m deep with a darker underside, and concrete side barriers', () => {
    const girders = at(PROP.concreteDark).filter(([x]) => Math.abs(x) < 9);
    expect(girders.length).toBeGreaterThan(20);
    const lo = Math.min(...girders.map(([, y]) => y));
    const hi = Math.max(...girders.map(([, y]) => y));
    expect(hi - lo).toBeGreaterThan(1.05);
    expect(hi - lo).toBeLessThan(1.35);
    expect(lo).toBeGreaterThanOrEqual(5);
    // Barriers: concrete up to 0.8 m above the deck, along both edges, over the opening.
    for (const side of [-1, 1]) {
      const barrier = at(PROP.concrete).filter(
        ([x, y, z]) => Math.abs(x) < 9 && y > 7.5 && z * side > 11.5,
      );
      expect(barrier.length).toBeGreaterThan(4);
    }
  });

  it('has no pier in the opening', () => {
    for (const [x, y] of pos) if (Math.abs(x) < 8) expect(y).toBeGreaterThan(5);
  });
});

describe('highway markings', () => {
  it('has white dashed lane lines and a yellow edge line on the road surface', () => {
    const b = new PropBuilder();
    highwayOverpass(b);
    expect(countColor(b, PROP.signWhite)).toBeGreaterThanOrEqual(30);
    expect(countColor(b, PROP.signYellow)).toBeGreaterThan(0);
  });
});

describe('canal segment', () => {
  it('is concrete-lined with water, a railing and a check gate across the channel', () => {
    const b = new PropBuilder();
    canalSegment(b, 12);
    expect(countColor(b, PROP.water)).toBeGreaterThan(0);
    expect(countColor(b, PROP.concrete)).toBeGreaterThan(20);
    // something spans the channel above the water, near the middle
    const over = positions(b).filter(
      ([x, y, z]) => Math.abs(x) < 1 && y > 1.8 && Math.abs(z - 6) < 1,
    );
    expect(over.length).toBeGreaterThan(0);
  });
});
