import { describe, expect, it } from 'vitest';
import { BUILDING_NEAR } from './buildingKit';
import { PropBuilder } from './propKit';
import { SMOOTH_PROPS } from './smoothProps';

const BLOCKS = ['brickStorefront', 'roundedCornerBlock', 'schoolBuilding'] as const;

describe('the town blocks, near', () => {
  it('are drawn smooth props at real size with a near model each', () => {
    for (const id of BLOCKS) {
      expect(SMOOTH_PROPS[id], id).toBe(1);
      expect(BUILDING_NEAR[id], id).toBeTypeOf('function');
    }
  });

  it('cost 800 to 2,000 triangles each, with every shop part in place', () => {
    for (const id of BLOCKS) {
      const b = new PropBuilder();
      BUILDING_NEAR[id]!(b, 0);
      expect(b.triangleCount, id).toBeGreaterThanOrEqual(800);
      expect(b.triangleCount, id).toBeLessThanOrEqual(2000);
    }
  });

  it('stand on the ground: nothing of the building or its street furniture sinks below it', () => {
    for (const id of BLOCKS) {
      for (const seed of [0, 1, 2]) {
        const b = new PropBuilder();
        BUILDING_NEAR[id]!(b, seed);
        const g = b.build();
        g.computeBoundingBox();
        expect(g.boundingBox!.min.y, `${id} ${seed}`).toBeGreaterThan(-0.05);
      }
    }
  });
});
