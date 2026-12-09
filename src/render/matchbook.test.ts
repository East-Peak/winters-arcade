import { describe, expect, it } from 'vitest';
import { BoxGeometry } from 'three';
import { createPickup, showPickup } from './actors';
import { cupLook } from './cupGhost';

describe('road matchbook', () => {
  it('has a flat paper cover and three diagonal red-headed matches', () => {
    const pickup = createPickup();
    expect(pickup.body.geometry).toBeInstanceOf(BoxGeometry);
    expect(pickup.cup.children).toHaveLength(4);
    const heads = pickup.rest.find((part) => part.name === 'match-heads')!;
    const shafts = pickup.rest.find((part) => part.name === 'match-shafts')!;
    expect(heads.geometry.index?.count).toBe(3 * 36);
    expect(shafts.geometry.index?.count).toBe(3 * 36);
    expect(heads.material.color.getHex()).toBe(0xd8432e);
    // Every shaft tilts: its first box's top center sits right of its bottom center.
    const positions = shafts.geometry.getAttribute('position');
    expect(positions.getX(0)).toBeGreaterThan(positions.getX(2));
  });
  it('retains the ghost and respawn presentation for every new part', () => {
    const pickup = createPickup();
    const ghost = cupLook({ kind: 'ghost', back: 1 }, 1);
    showPickup(pickup, ghost, 0.5, 1);
    for (const part of pickup.rest) {
      expect(part.visible).toBe(true);
      expect(part.material.opacity).toBe(ghost.opacity);
    }
    showPickup(pickup, cupLook({ kind: 'respawning', progress: 0.5 }, 0), 0.5, 0);
    expect(pickup.body.material.wireframe).toBe(true);
    expect(pickup.rest.every((part) => !part.visible)).toBe(true);
  });
});
