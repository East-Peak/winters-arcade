import { Box3 } from 'three';
import { describe, expect, it } from 'vitest';
import { describeProps } from './propHarness';
import { PropBuilder } from './propKit';
import { fruitStand, hayBarn, landmarkProps, MAST_TOP, radioMast } from './landmarks';
import { produceStand } from './farmBuildings';

const bounds = (b: PropBuilder): Box3 =>
  new Box3().setFromBufferAttribute(b.build().getAttribute('position') as never);

describeProps('landmark', landmarkProps);

describe('the radio mast', () => {
  it('is a banded lattice tower about 40 m tall with a hut and a fenced yard, its top at MAST_TOP', () => {
    const b = new PropBuilder();
    radioMast(b);
    const box = bounds(b);
    expect(box.max.y).toBeGreaterThan(38);
    expect(box.max.y).toBeLessThanOrEqual(MAST_TOP + 0.5);
    expect(MAST_TOP).toBeGreaterThan(38);
    expect(box.min.y).toBeGreaterThanOrEqual(-0.05);
    // The tower is slim: a few metres across at its foot; the yard is the widest thing.
    expect(box.max.x - box.min.x).toBeLessThan(14);
    expect(b.triangleCount).toBeGreaterThan(300);
  });
});

describe('the hay barn', () => {
  it('is an open pole barn about 10 by 6 m, 5 to 6 m at the ridge, stacked with hay', () => {
    const b = new PropBuilder();
    hayBarn(b);
    const box = bounds(b);
    expect(box.max.x - box.min.x).toBeGreaterThan(9);
    expect(box.max.x - box.min.x).toBeLessThan(14);
    expect(box.max.y).toBeGreaterThan(5);
    expect(box.max.y).toBeLessThan(7.5);
  });
});

describe('the fruit stand', () => {
  it('is the produce stand with a lettered board in front (FRUIT over EGGS), a few hundred triangles more', () => {
    const [a, b] = [new PropBuilder(), new PropBuilder()];
    produceStand(a);
    fruitStand(b);
    expect(b.triangleCount).toBeGreaterThan(a.triangleCount + 40);
    expect(bounds(b).max.z).toBeGreaterThan(bounds(a).max.z);
  });
});
