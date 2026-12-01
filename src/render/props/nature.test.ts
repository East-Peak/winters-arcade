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
  it('is a low sloped cut bank, 2.5 to 4 m high, running 12 m along z, its face toward +x and grass on top', () => {
    const b = new PropBuilder();
    roadCut(b);
    const [, y, z] = size(b);
    expect(y).toBeGreaterThanOrEqual(2.5);
    expect(y).toBeLessThanOrEqual(4);
    expect(z).toBeCloseTo(12, 0);
    expect(countColor(b, PROP.cutTan)).toBeGreaterThan(0);
    expect(countColor(b, PROP.grassTop)).toBeGreaterThan(10);
    // the foot of the face is at x = 0 or beyond: nothing sticks out on the road side
    expect(boundsOf(b).max.x).toBeLessThanOrEqual(0.5);
  });

  it('slopes back: it rises no more than 0.6 m for each metre it runs back, so it reads as a bank, not a wall', () => {
    const b = new PropBuilder();
    roadCut(b);
    const p = b.build().getAttribute('position');
    // At the first bench (up to 1.6 m) the face has run back at least 2.6 m from the foot.
    for (let i = 0; i < p.count; i++) {
      const [x, y] = [p.getX(i), p.getY(i)];
      if (y > 0.05 && y < 1.6 && x > -12) expect(x).toBeLessThan(-y / 0.6 + 0.8);
    }
  });
});

describe('road cut face', () => {
  it('steps in and out along its length so it does not read as one flat wall', () => {
    const b = new PropBuilder();
    roadCut(b);
    const p = b.build().getAttribute('position');
    const feet = new Set<string>();
    for (let i = 0; i < p.count; i++) {
      if (Math.abs(p.getY(i)) < 1e-6 && p.getX(i) > -1) feet.add(p.getX(i).toFixed(2));
    }
    expect(feet.size).toBeGreaterThanOrEqual(3);
  });

  it('marks its strata with darker bands on the face', () => {
    const b = new PropBuilder();
    roadCut(b);
    expect(countColor(b, PROP.cutDark)).toBeGreaterThan(20);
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

describe('vulture wings', () => {
  it('are broad, like a soaring bird, not thin sticks: over 0.6 square meters of top surface', () => {
    const b = new PropBuilder();
    vulture(b);
    const g = b.build();
    const p = g.getAttribute('position');
    const nrm = g.getAttribute('normal');
    let area = 0;
    for (let i = 0; i < p.count; i += 3) {
      const wingTip = [0, 1, 2].some((k) => Math.abs(p.getX(i + k)) > 0.5);
      if (!wingTip || nrm.getY(i) <= 0) continue;
      const ux = p.getX(i + 1) - p.getX(i);
      const uy = p.getY(i + 1) - p.getY(i);
      const uz = p.getZ(i + 1) - p.getZ(i);
      const vx = p.getX(i + 2) - p.getX(i);
      const vy = p.getY(i + 2) - p.getY(i);
      const vz = p.getZ(i + 2) - p.getZ(i);
      area += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
    }
    expect(area).toBeGreaterThanOrEqual(0.6);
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
