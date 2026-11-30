import { describe, expect, it } from 'vitest';
import { deadSnag, natureProps, roadCut, rockOutcrop, vulture } from './nature';
import { boundsOf, countColor, describeProps } from './propHarness';
import { PropBuilder } from './propKit';
import { PROP } from './propPalette';

describeProps('nature', natureProps);

const size = (b: PropBuilder): [number, number, number] => {
  const box = boundsOf(b);
  return [box.max.x - box.min.x, box.max.y - box.min.y, box.max.z - box.min.z];
};

describe('rock outcrop', () => {
  it('has three different variants, all lit lighter on top than on the sides', () => {
    const shapes = new Set<string>();
    for (const v of [0, 1, 2] as const) {
      const b = new PropBuilder();
      rockOutcrop(b, v);
      expect(countColor(b, PROP.rockLight)).toBeGreaterThan(0);
      expect(countColor(b, PROP.rockDark) + countColor(b, PROP.rockMid)).toBeGreaterThan(0);
      shapes.add(
        size(b)
          .map((n) => n.toFixed(2))
          .join('x'),
      );
    }
    expect(shapes.size).toBe(3);
  });

  it('stays between 1 and 6 m tall', () => {
    for (const v of [0, 1, 2] as const) {
      const b = new PropBuilder();
      rockOutcrop(b, v);
      expect(size(b)[1]).toBeGreaterThan(1);
      expect(size(b)[1]).toBeLessThan(6);
    }
  });
});

describe('road cut', () => {
  it('is a stepped tan wall 6 m or more high, running 12 m along z, its face toward +x', () => {
    const b = new PropBuilder();
    roadCut(b);
    const [, y, z] = size(b);
    expect(y).toBeGreaterThanOrEqual(6);
    expect(z).toBeCloseTo(12, 0);
    expect(countColor(b, PROP.cutTan)).toBeGreaterThan(0);
    // the foot of the face is at x = 0 or beyond: nothing sticks out on the road side
    expect(boundsOf(b).max.x).toBeLessThanOrEqual(0.5);
  });
});

describe('dead snag', () => {
  it('is a bare silver trunk with broken branches, 7 m or so', () => {
    const b = new PropBuilder();
    deadSnag(b);
    expect(size(b)[1]).toBeGreaterThan(6);
    expect(size(b)[1]).toBeLessThan(9);
    expect(size(b)[0]).toBeGreaterThan(2);
    expect(countColor(b, PROP.snag)).toBeGreaterThan(0);
    expect(countColor(b, PROP.leaf)).toBe(0);
  });
});

describe('vulture', () => {
  it('is a flat dark silhouette with a wingspan near 1.7 m and a raised wing V', () => {
    const b = new PropBuilder();
    vulture(b);
    const [x, y] = size(b);
    expect(x).toBeGreaterThan(1.5);
    expect(x).toBeLessThan(1.9);
    expect(y).toBeGreaterThan(0.15);
    expect(countColor(b, PROP.vulture)).toBeGreaterThan(10);
  });
});
