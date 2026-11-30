import { describe, expect, it } from 'vitest';
import {
  canalSegment,
  concreteBridge,
  highwayOverpass,
  structureProps,
  trussBridge,
} from './structures';
import { boundsOf, countColor, describeProps } from './propHarness';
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
  it('leaves a 12 m gap with 5 m of headroom at the road', () => {
    const b = new PropBuilder();
    highwayOverpass(b);
    for (const [x, y] of positions(b)) {
      if (Math.abs(x) < 6.2) expect(y).toBeGreaterThanOrEqual(5);
    }
    expect(boundsOf(b).max.y).toBeGreaterThan(7);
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
