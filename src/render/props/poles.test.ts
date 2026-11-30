import { Box3 } from 'three';
import { describe, expect, it } from 'vitest';
import { describeProps } from './propHarness';
import { PropBuilder } from './propKit';
import {
  latticeTower,
  poleProps,
  utilityPole,
  utilityPoleSpan,
  POLE_ARM_HEIGHT,
  POLE_SPAN,
} from './poles';

const bounds = (b: PropBuilder): Box3 =>
  new Box3().setFromBufferAttribute(b.build().getAttribute('position') as never);

describeProps('pole', poleProps);

describe('utility pole', () => {
  it('is about 10.5 m with a crossarm near the top', () => {
    const b = new PropBuilder();
    utilityPole(b);
    expect(bounds(b).max.y).toBeCloseTo(10.5, 0);
    expect(POLE_ARM_HEIGHT).toBeGreaterThan(9);
    expect(POLE_ARM_HEIGHT).toBeLessThan(10.5);
    // the arm is wider than the pole
    expect(bounds(b).max.x - bounds(b).min.x).toBeGreaterThan(2);
  });
});

describe('a span of two poles', () => {
  it('strings three wires that sag between the arms', () => {
    const b = new PropBuilder();
    utilityPoleSpan(b);
    const box = bounds(b);
    expect(box.max.z - box.min.z).toBeGreaterThan(POLE_SPAN);
    const single = new PropBuilder();
    utilityPole(single);
    // two poles plus 3 wires of 3 segments, 6 triangles each
    expect(b.triangleCount).toBe(2 * single.triangleCount + 3 * 3 * 6);
  });
});

describe('lattice power tower', () => {
  it('is about 30 m, four legs wide at the base, under 120 triangles', () => {
    const b = new PropBuilder();
    latticeTower(b);
    const box = bounds(b);
    expect(box.max.y).toBeCloseTo(30, 0);
    expect(box.max.z - box.min.z).toBeGreaterThan(5);
    expect(b.triangleCount).toBeLessThan(120);
  });

  it('carries three arms: wide members at three separate heights', () => {
    const b = new PropBuilder();
    latticeTower(b);
    const p = b.build().getAttribute('position');
    const levels = new Set<number>();
    for (let i = 0; i < p.count; i++) {
      if (Math.abs(p.getX(i)) > 4.5 && p.getY(i) > 10) levels.add(Math.round(p.getY(i) / 3));
    }
    // arm tips at 16, 21.5 and 27 m, with their insulator strings hanging just below
    expect(levels.size).toBeGreaterThanOrEqual(3);
    expect(Math.max(...[...p.array].filter((_, i) => i % 3 === 0).map(Math.abs))).toBeGreaterThan(
      5,
    );
  });
});
