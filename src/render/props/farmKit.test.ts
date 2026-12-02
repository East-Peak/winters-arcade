import { describe, expect, it } from 'vitest';
import { PERSON_SCALE } from '../personBody';
import { SMOOTH_PROPS } from './smoothProps';
import { haulingTruckLump, standpipeLump, tractorWagonLump } from './farmKit';

const MODELS = {
  tractorWagon: tractorWagonLump,
  haulingTruck: haulingTruckLump,
  standpipe: standpipeLump,
};

describe('the farm machines', () => {
  it('are drawn smooth at the riders scale, near and far', () => {
    for (const id of Object.keys(MODELS)) expect(SMOOTH_PROPS[id], id).toBe(PERSON_SCALE);
  });

  it('have a heavier near model than the far one, and both stand on the ground', () => {
    for (const [id, make] of Object.entries(MODELS)) {
      const near = make(true).build();
      const far = make(false).build();
      expect(near.getIndex()!.count, id).toBeGreaterThan(far.getIndex()!.count);
      for (const g of [near, far]) {
        g.computeBoundingBox();
        expect(g.boundingBox!.min.y, id).toBeGreaterThan(-0.05);
        expect(g.boundingBox!.min.y, id).toBeLessThan(0.1);
      }
    }
  });

  it('face +z: the tractor and wagon run along z, the tractor in front, 5 to 8 m long in life metres', () => {
    const g = tractorWagonLump(true).build();
    g.computeBoundingBox();
    const box = g.boundingBox!;
    expect(box.max.z - box.min.z).toBeGreaterThan(5);
    expect(box.max.z - box.min.z).toBeLessThan(8);
    expect(box.max.z).toBeGreaterThan(Math.abs(box.min.z) * 0.2);
    // The driver sits up on the seat, 2.2 m or more.
    expect(box.max.y).toBeGreaterThan(2.2);
  });

  it('give the tractor tread blocks and the wagon stakes only near', () => {
    const near = tractorWagonLump(true, false).build().getIndex()!.count / 3;
    const far = tractorWagonLump(false, false).build().getIndex()!.count / 3;
    expect(near).toBeGreaterThan(far * 2);
    expect(near).toBeLessThan(2800);
  });
});
