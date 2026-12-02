import { describe, expect, it } from 'vitest';
import { BUILDING_NEAR } from './buildingKit';
import { boundsOf, countColor } from './propHarness';
import { PropBuilder } from './propKit';
import { PROP } from './propPalette';
import { PROP_LIBRARY } from './index';

const near = (id: string, seed: number): PropBuilder => {
  const b = new PropBuilder();
  BUILDING_NEAR[id]!(b, seed);
  return b;
};
// The town blocks (with their street furniture in front) are checked in townKit.test.ts.
const TOWN = ['brickStorefront', 'roundedCornerBlock', 'schoolBuilding'];
const IDS = Object.keys(BUILDING_NEAR).filter((id) => !TOWN.includes(id));

describe('the buildings near the road, near models', () => {
  it('have 150 to 1,500 triangles each (the houses 500 and more), and far more than the cheap model', () => {
    for (const id of IDS) {
      const spec = PROP_LIBRARY.find((p) => p.id === id)!;
      const n = near(id, 0).triangleCount;
      const least: Record<string, number> = {
        shed: 150,
        pumpHouse: 200,
        tankHouse: 300,
        produceStand: 300,
        'barn:red': 600,
        'barn:white': 600,
      };
      expect(n, id).toBeGreaterThanOrEqual(least[id] ?? 500);
      expect(n, id).toBeLessThanOrEqual(1500);
      const far = new PropBuilder();
      spec.build(far);
      expect(n, id).toBeGreaterThan(far.triangleCount * 2.5);
    }
  });

  it('keep the real size of the library model (a roof overhang and a porch add under a metre) and stand on the ground', () => {
    for (const id of IDS) {
      const spec = PROP_LIBRARY.find((p) => p.id === id)!;
      const box = boundsOf(near(id, 0));
      expect(Math.abs(box.min.y), id).toBeLessThan(0.05);
      expect(box.max.x - box.min.x, id).toBeLessThan(spec.size[0] + 2.2);
      expect(box.max.y - box.min.y, id).toBeLessThan(spec.size[1] + 1.2);
      expect(box.max.z - box.min.z, id).toBeLessThan(spec.size[2] + 3.2);
      expect(box.max.x - box.min.x, id).toBeGreaterThan(spec.size[0] * 0.85);
    }
  });

  it('have windows with a darker pane and a pale glint facet, and a door in a frame', () => {
    const house = near('ruralHouse', 0);
    expect(countColor(house, PROP.glass)).toBeGreaterThan(20);
    expect(countColor(house, PROP.door)).toBeGreaterThan(5);
    expect(countColor(house, PROP.trim)).toBeGreaterThan(60);
  });

  it('wear one memorable touch that varies with the seed', () => {
    const [a, b, c] = [0, 1, 2].map((s) => near('ruralHouse', s).triangleCount);
    expect(new Set([a, b, c]).size).toBe(3);
  });

  it('give the barn battens, a hay door with a hood and an X-braced main door', () => {
    const barn = near('barn:red', 0);
    expect(barn.triangleCount).toBeGreaterThan(600);
    expect(countColor(barn, PROP.door)).toBeGreaterThan(5);
  });
});
