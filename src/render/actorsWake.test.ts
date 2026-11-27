import { describe, expect, it } from 'vitest';
import { shelterOf } from '../sim';
import { createRider, shapeWake } from './actors';
import { wakeVertices } from './wakePlan';

describe('reshaping a rider wake', () => {
  it('keeps the bounding sphere around every vertex, so culling never hides a visible wake', () => {
    const actor = createRider(1, false);
    const geometry = actor.wake.geometry;
    geometry.computeBoundingSphere();
    for (const shelter of [shelterOf(12, 0, 7), shelterOf(12, 7, 0), shelterOf(20, -5, -4)]) {
      shapeWake(actor, shelter);
      const sphere = geometry.boundingSphere!;
      const v = wakeVertices(shelter);
      for (let i = 0; i < v.length; i += 3) {
        const d = Math.hypot(
          (v[i] as number) - sphere.center.x,
          (v[i + 1] as number) - sphere.center.y,
          (v[i + 2] as number) - sphere.center.z,
        );
        expect(d).toBeLessThanOrEqual(sphere.radius + 1e-6);
      }
    }
  });
});
