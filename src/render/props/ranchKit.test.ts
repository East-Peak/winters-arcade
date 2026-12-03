import { describe, expect, it } from 'vitest';
import { PERSON_SCALE } from '../personBody';
import { CATTLE, cattleLump } from './ranchKit';
import { SMOOTH_PROPS } from './smoothProps';
import { PROP_LIBRARY } from './index';

describe('the cattle', () => {
  it('are three smooth props at the riders scale, each with a flat stand-in in the library', () => {
    for (const id of CATTLE) {
      expect(SMOOTH_PROPS[id], id).toBe(PERSON_SCALE);
      expect(
        PROP_LIBRARY.some((p) => p.id === id),
        id,
      ).toBe(true);
    }
    expect(CATTLE).toHaveLength(3);
  });

  it('stand on the ground, 2 to 2.6 m long facing +z, 1.2 to 1.5 m at the back, near and far', () => {
    for (const id of CATTLE) {
      for (const near of [true, false]) {
        const g = cattleLump(id, near).build();
        g.computeBoundingBox();
        const box = g.boundingBox!;
        expect(box.min.y, id).toBeGreaterThan(-0.05);
        expect(box.min.y, id).toBeLessThan(0.05);
        expect(box.max.z - box.min.z, id).toBeGreaterThan(2);
        expect(box.max.z - box.min.z, id).toBeLessThan(2.6);
        expect(box.max.y, id).toBeGreaterThan(1.25);
        expect(box.max.y, id).toBeLessThan(1.6);
      }
    }
  });

  it('have a heavier near model, and fewer than 2000 triangles near', () => {
    for (const id of CATTLE) {
      const near = cattleLump(id, true).build().getIndex()!.count / 3;
      const far = cattleLump(id, false).build().getIndex()!.count / 3;
      expect(near, id).toBeGreaterThan(far);
      expect(near, id).toBeLessThan(2000);
    }
  });

  it('turn the head toward +x to watch the rider (kind 3), and move nothing else, only near', () => {
    const near = cattleLump('cattle:angus', true).build();
    const motion = near.getAttribute('motion');
    const pos = near.getAttribute('position');
    expect(motion).toBeDefined();
    let headMoved = 0;
    let bodyMoved = 0;
    let maxX = 0;
    for (let i = 0; i < pos.count; i++) {
      const kind = Math.floor(motion!.getW(i) / 10);
      const d = Math.hypot(motion!.getX(i), motion!.getY(i), motion!.getZ(i));
      if (kind === 3) {
        if (pos.getZ(i) > 0.9) headMoved++;
        else bodyMoved++;
        maxX = Math.max(maxX, motion!.getX(i));
      } else {
        expect(d).toBe(0);
      }
    }
    expect(headMoved).toBeGreaterThan(20);
    expect(bodyMoved).toBeLessThan(headMoved);
    // The muzzle swings a good way round: more than 0.3 m to the side.
    expect(maxX).toBeGreaterThan(0.3);
    expect(cattleLump('cattle:angus', false).build().hasAttribute('motion')).toBe(false);
  });
});
