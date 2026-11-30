import { describe, expect, it } from 'vitest';
import {
  culvertHeadwall,
  ditchSegment,
  farmEquipmentProps,
  haulingTruck,
  sheep,
  standpipe,
  tractorWagon,
} from './farmEquipment';
import { boundsOf, centroidOfColor, countColor, describeProps } from './propHarness';
import { PropBuilder } from './propKit';
import { PROP } from './propPalette';

describeProps('farm equipment', farmEquipmentProps);

const size = (b: PropBuilder): [number, number, number] => {
  const box = boundsOf(b);
  return [box.max.x - box.min.x, box.max.y - box.min.y, box.max.z - box.min.z];
};

describe('orchard tractor with red wagon', () => {
  it('is a tractor and a red wagon in tow, over 7 m long, with black tires', () => {
    const b = new PropBuilder();
    tractorWagon(b);
    expect(size(b)[2]).toBeGreaterThan(7);
    expect(countColor(b, PROP.wagonRed)).toBeGreaterThan(10);
    expect(countColor(b, PROP.tractorGreen)).toBeGreaterThan(10);
    expect(countColor(b, PROP.tireBlack)).toBeGreaterThan(10);
  });

  it('puts the tractor in front, facing +z', () => {
    const b = new PropBuilder();
    tractorWagon(b);
    expect(centroidOfColor(b, PROP.tractorGreen)[2]).toBeGreaterThan(
      centroidOfColor(b, PROP.wagonRed)[2],
    );
  });
});

describe('hauling truck with two open trailers', () => {
  it('is a long rig with two loaded trailers', () => {
    const b = new PropBuilder();
    haulingTruck(b);
    expect(size(b)[2]).toBeGreaterThan(22);
    expect(size(b)[1]).toBeLessThan(4.2);
    expect(countColor(b, PROP.truckBlue)).toBeGreaterThan(0);
    // two cargo tops, two vertices-in-six each
    expect(countColor(b, PROP.wagonRed)).toBeGreaterThanOrEqual(12);
  });
});

describe('standpipe, ditch, culvert', () => {
  it('a standpipe is a concrete riser about 1.4 m tall', () => {
    const b = new PropBuilder();
    standpipe(b);
    expect(size(b)[1]).toBeGreaterThan(1.2);
    expect(size(b)[1]).toBeLessThan(1.7);
    expect(countColor(b, PROP.concrete)).toBeGreaterThan(0);
  });

  it('a ditch segment is a dark channel between two banks', () => {
    const b = new PropBuilder();
    ditchSegment(b, 8);
    expect(size(b)[2]).toBeCloseTo(8, 1);
    expect(countColor(b, 0x1f2912)).toBeGreaterThan(0);
  });

  it('a culvert headwall has a dark opening in a concrete face', () => {
    const b = new PropBuilder();
    culvertHeadwall(b);
    expect(countColor(b, PROP.signBlack)).toBeGreaterThan(0);
    expect(countColor(b, PROP.concrete)).toBeGreaterThan(0);
  });
});

describe('sheep', () => {
  it('is woolly and under a meter high', () => {
    const b = new PropBuilder();
    sheep(b);
    expect(size(b)[1]).toBeLessThan(1.0);
    expect(countColor(b, PROP.wool)).toBeGreaterThan(0);
    expect(countColor(b, PROP.sheepFace)).toBeGreaterThan(0);
  });
});
