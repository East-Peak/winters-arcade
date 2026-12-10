import { Color } from 'three';
import { PROP } from './propPalette';
import { crowdBarrierLump } from './streetKit';
import { describe, expect, it } from 'vitest';
import { PERSON_SCALE } from '../personBody';
import { SMOOTH_PROPS } from './smoothProps';
import {
  haulingTruckLump,
  standpipeLump,
  tractorDiscLump,
  tractorDriver,
  tractorWagonLump,
} from './farmKit';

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
    // The exhaust stack stands over 2 m up.
    expect(box.max.y).toBeGreaterThan(2.1);
  });

  it('give the tractor tread blocks and the wagon stakes only near', () => {
    const near = tractorWagonLump(true).build().getIndex()!.count / 3;
    const far = tractorWagonLump(false).build().getIndex()!.count / 3;
    expect(near).toBeGreaterThan(far * 2);
    expect(near).toBeLessThan(2800);
  });
});

describe('the tractor, to the vehicle standard', () => {
  it('has a driver built from the rider body, seated (feet on the footplate, knees bent), lighter far', () => {
    const near = tractorDriver(false);
    const far = tractorDriver(true);
    near.computeBoundingBox();
    expect(near.boundingBox!.min.y).toBeCloseTo(0, 1);
    // Seated: a head under 1.45 m above the footplate (standing is 1.7), but a person, not a lump.
    expect(near.boundingBox!.max.y).toBeGreaterThan(1.0);
    expect(near.boundingBox!.max.y).toBeLessThan(1.45);
    expect(far.getIndex()!.count).toBeLessThan(near.getIndex()!.count);
  });

  it('tows a disc harrow that reads as one: a frame and eight or more steel discs near', () => {
    const near = tractorDiscLump(true).build().getIndex()!.count / 3;
    const wagon = tractorWagonLump(true).build().getIndex()!.count / 3;
    const far = tractorDiscLump(false).build().getIndex()!.count / 3;
    expect(near).toBeGreaterThan(1500);
    expect(near).toBeLessThan(wagon + 1200);
    expect(far).toBeLessThan(near / 2);
  });

  it('has no driver blobs left in the lump (he is a figure of his own)', () => {
    const g = tractorWagonLump(true).build();
    g.computeBoundingBox();
    // Without him the tallest thing is the exhaust at about 2.2 m, not a head on a seat.
    expect(g.boundingBox!.max.y).toBeLessThan(2.4);
  });
});

for (const near of [true, false]) {
  it(`closes the barrier with a supported end at LOD ${near}`, () => {
    const p = crowdBarrierLump(near).build().getAttribute('position');
    const end = Array.from({ length: p.count }, (_, i) => i).filter(
      (i) => Math.abs(p.getZ(i) - 5) < 0.08,
    );
    expect(end.some((i) => p.getY(i) < 0.08 && Math.abs(p.getX(i)) > 0.2)).toBe(true);
    expect(end.some((i) => p.getY(i) < 0.1 && Math.abs(p.getX(i)) < 0.05)).toBe(true);
  });
  it(`keeps tractor body green at LOD ${near}`, () => {
    const c = tractorWagonLump(near).build().getAttribute('color');
    const orange = new Color(PROP.tractorOrange);
    for (let i = 0; i < c.count; i++)
      expect(
        Math.abs(c.getX(i) - orange.r) +
          Math.abs(c.getY(i) - orange.g) +
          Math.abs(c.getZ(i) - orange.b),
      ).toBeGreaterThan(0.001);
  });
  it(`has cab glazing and a recessed irregular load at LOD ${near}`, () => {
    const g = haulingTruckLump(near).build(),
      p = g.getAttribute('position'),
      c = g.getAttribute('color');
    const glass = new Color(PROP.glass),
      tomato = new Color(PROP.wagonRed);
    const ids = (color: Color) =>
      Array.from({ length: c.count }, (_, i) => i).filter(
        (i) =>
          Math.abs(c.getX(i) - color.r) +
            Math.abs(c.getY(i) - color.g) +
            Math.abs(c.getZ(i) - color.b) <
          0.001,
      );
    expect(ids(glass).length).toBeGreaterThanOrEqual(12);
    const load = ids(tomato);
    expect(load.length).toBeGreaterThan(20);
    const rim = Math.max(
      ...ids(new Color(PROP.galvanized))
        .filter((i) => p.getZ(i) < -3)
        .map((i) => p.getY(i)),
    );
    // Recessed valleys and visible crowns: it must read as loose produce from the road, too.
    expect(Math.min(...load.map((i) => p.getY(i)))).toBeLessThan(rim - 0.06);
    expect(load.filter((i) => p.getY(i) > rim + 0.07).length).toBeGreaterThan(5);
    expect(Math.max(...load.map((i) => p.getY(i)))).toBeLessThan(2.17);
    expect(new Set(load.map((i) => p.getY(i).toFixed(2))).size).toBeGreaterThan(5);
  });
}
