import { describe, expect, it } from 'vitest';
import {
  barn,
  farmhouse,
  farmBuildingProps,
  grainBin,
  hayStack,
  produceStand,
  pumpHouse,
  tankHouse,
} from './farmBuildings';
import { boundsOf, countColor, describeProps } from './propHarness';
import { PropBuilder } from './propKit';
import { PROP } from './propPalette';

describeProps('farm building', farmBuildingProps);

const size = (b: PropBuilder): [number, number, number] => {
  const box = boundsOf(b);
  return [box.max.x - box.min.x, box.max.y - box.min.y, box.max.z - box.min.z];
};

describe('barn', () => {
  it('comes in a red and a weathered white colorway with the same shape', () => {
    const red = new PropBuilder();
    barn(red, 'red');
    const white = new PropBuilder();
    barn(white, 'white');
    expect(size(red)).toEqual(size(white));
    expect(countColor(red, PROP.barnRed)).toBeGreaterThan(20);
    expect(countColor(white, PROP.barnRed)).toBe(0);
    expect(countColor(white, PROP.barnWhite)).toBeGreaterThan(20);
  });

  it('has a gable roof well above its eaves and a door that reads dark', () => {
    const b = new PropBuilder();
    barn(b, 'red');
    expect(boundsOf(b).max.y).toBeGreaterThan(8);
    expect(countColor(b, PROP.door)).toBeGreaterThan(0);
  });
});

describe('red barn trim', () => {
  it('has white trim on the door X and the gable corners, as a red barn does', () => {
    const b = new PropBuilder();
    barn(b, 'red');
    expect(countColor(b, PROP.trim)).toBeGreaterThanOrEqual(60);
  });
});

describe('grain bin', () => {
  it('is round: as wide one way as the other', () => {
    const b = new PropBuilder();
    grainBin(b);
    const [x, y, z] = size(b);
    expect(Math.abs(x - z) / x).toBeLessThan(0.05);
    expect(y).toBeGreaterThan(7);
  });
});

describe('pump house, tank house', () => {
  it('a pump house is a small shed', () => {
    const b = new PropBuilder();
    pumpHouse(b);
    const [x, y, z] = size(b);
    expect(Math.max(x, z)).toBeLessThan(5);
    expect(y).toBeLessThan(4);
  });

  it('a tank house is tall and narrow', () => {
    const b = new PropBuilder();
    tankHouse(b);
    const [x, y, z] = size(b);
    expect(y / Math.max(x, z)).toBeGreaterThan(1.5);
  });
});

describe('farmhouse', () => {
  it('has a porch that comes out in front of the walls', () => {
    const b = new PropBuilder();
    farmhouse(b);
    const [, , z] = size(b);
    expect(z).toBeGreaterThan(11);
    expect(countColor(b, PROP.trim)).toBeGreaterThan(0);
  });
});

describe('produce stand and hay stack', () => {
  it('a produce stand has a striped awning and no lettering', () => {
    const b = new PropBuilder();
    produceStand(b);
    expect(countColor(b, PROP.awningRed)).toBeGreaterThan(0);
    expect(countColor(b, PROP.awningCream)).toBeGreaterThan(0);
    expect(b.build().getAttribute('uv')).toBeUndefined();
  });

  it('a hay stack is two meters or so tall, in steps', () => {
    const b = new PropBuilder();
    hayStack(b);
    expect(size(b)[1]).toBeGreaterThan(1.8);
    expect(countColor(b, PROP.hay)).toBeGreaterThan(0);
    expect(countColor(b, PROP.hayDark)).toBeGreaterThan(0);
  });
});
