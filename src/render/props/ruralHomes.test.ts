import { describe, expect, it } from 'vitest';
import { boundsOf, countColor, describeProps } from './propHarness';
import { PropBuilder } from './propKit';
import { PROP } from './propPalette';
import { ruralHomeProps, ruralHouse, shed, vineyardBlock, yardTree } from './ruralHomes';

describeProps('rural home', ruralHomeProps);

const size = (b: PropBuilder): [number, number, number] => {
  const box = boundsOf(b);
  return [box.max.x - box.min.x, box.max.y - box.min.y, box.max.z - box.min.z];
};

describe('the rural house', () => {
  it('is a low single-story house, longer than deep, under 5 m to the ridge, with a door and windows on the front', () => {
    const b = new PropBuilder();
    ruralHouse(b);
    const [w, h, d] = size(b);
    expect(w).toBeGreaterThan(10);
    expect(d).toBeGreaterThan(6);
    expect(w).toBeGreaterThan(d);
    expect(h).toBeGreaterThan(3.5);
    expect(h).toBeLessThan(5.5);
    expect(countColor(b, PROP.door)).toBeGreaterThan(0);
    expect(countColor(b, PROP.glass)).toBeGreaterThan(4);
  });

  it('is lower than the two-story farmhouse (9.4 m), so the two read apart along the road', () => {
    const b = new PropBuilder();
    ruralHouse(b);
    expect(boundsOf(b).max.y).toBeLessThan(9.4);
  });
});

describe('the shed', () => {
  it('is a small outbuilding, under 4 m tall and 6 m long', () => {
    const b = new PropBuilder();
    shed(b);
    const [w, h, d] = size(b);
    expect(Math.max(w, d)).toBeLessThan(6.5);
    expect(h).toBeLessThan(4);
    expect(h).toBeGreaterThan(2);
  });
});

describe('the yard tree', () => {
  it('is a broad oak: wider than a house door, 6 to 9 m tall, a brown trunk under a green crown', () => {
    const b = new PropBuilder();
    yardTree(b);
    const [w, h] = size(b);
    expect(h).toBeGreaterThan(6);
    expect(h).toBeLessThan(9);
    expect(w).toBeGreaterThan(5);
    expect(countColor(b, PROP.woodDark)).toBeGreaterThan(0);
    expect(countColor(b, PROP.leaf)).toBeGreaterThan(10);
  });
});

describe('the vineyard block', () => {
  it('is a 30 m square of low trellis rows, under 2 m tall, in green with posts', () => {
    const b = new PropBuilder();
    vineyardBlock(b);
    const [w, h, d] = size(b);
    expect(w).toBeGreaterThan(28);
    expect(d).toBeGreaterThan(28);
    expect(h).toBeLessThan(2);
    expect(h).toBeGreaterThan(1.2);
    expect(countColor(b, PROP.leaf)).toBeGreaterThan(30);
    expect(countColor(b, PROP.postWeathered)).toBeGreaterThan(10);
  });
});
