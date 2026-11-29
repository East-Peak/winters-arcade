import { Box3, Mesh, MeshLambertMaterial } from 'three';
import { describe, expect, it } from 'vitest';
import { createRider, type RiderActor } from './actors';
import { KITS } from './palette';

function stats(actor: RiderActor): { meshes: number; triangles: number } {
  let meshes = 0;
  let triangles = 0;
  actor.root.traverse((node) => {
    if (!(node instanceof Mesh)) return;
    meshes++;
    const g = node.geometry;
    triangles += (g.index ? g.index.count : g.getAttribute('position').count) / 3;
  });
  return { meshes, triangles };
}

const colors = (actor: RiderActor): Set<number> => {
  const found = new Set<number>();
  actor.root.traverse((node) => {
    if (node instanceof Mesh && node.material instanceof MeshLambertMaterial) {
      found.add(node.material.color.getHex());
    }
  });
  return found;
};

describe('the default rider model', () => {
  it('is unchanged: its part count and triangle count are pinned', () => {
    expect(stats(createRider(1, false))).toEqual({ meshes: 14, triangles: 230 });
    expect(stats(createRider(0, true))).toEqual({ meshes: 15, triangles: 238 });
    expect(stats(createRider(1, false, 'default'))).toEqual({ meshes: 14, triangles: 230 });
  });
});

describe('the fine rider model', () => {
  it('has two to three times the triangles of the default', () => {
    const ratio = stats(createRider(1, false, 'fine')).triangles / 230;
    expect(ratio).toBeGreaterThanOrEqual(2);
    expect(ratio).toBeLessThanOrEqual(3);
  });

  it('keeps the joints body language drives: two legs on hip pivots, a torso, a lean group', () => {
    const actor = createRider(2, false, 'fine');
    expect(actor.legs).toHaveLength(2);
    for (const leg of actor.legs) {
      expect(leg.parent?.position.y).toBeCloseTo(1.02);
      expect(leg.parent?.position.z).toBeCloseTo(0.22);
    }
    expect(actor.torso.position.y).toBeCloseTo(1.04);
    expect(actor.torso.rotation.x).toBeCloseTo(-0.95);
    expect(actor.lean.scale.x).toBeCloseTo(1.3);
  });

  it('wears the kit: jersey, shorts and helmet colors are all present', () => {
    const kit = KITS[3]!;
    const found = colors(createRider(3, false, 'fine'));
    expect(found.has(kit.jersey)).toBe(true);
    expect(found.has(kit.shorts)).toBe(true);
    expect(found.has(kit.helmet)).toBe(true);
  });

  it('keeps the silhouette: the same footprint and height as the default, within a hand', () => {
    const size = (actor: RiderActor) =>
      new Box3().setFromObject(actor.lean).getSize(new Box3().max);
    const a = size(createRider(1, false));
    const b = size(createRider(1, false, 'fine'));
    expect(Math.abs(a.x - b.x)).toBeLessThan(0.35);
    expect(Math.abs(a.y - b.y)).toBeLessThan(0.35);
    expect(Math.abs(a.z - b.z)).toBeLessThan(0.35);
  });

  it('still carries the player marker and a wake', () => {
    const player = createRider(0, true, 'fine');
    expect(player.lean.getObjectByName('marker')).toBeDefined();
    expect(player.wake.visible).toBe(false);
    expect(createRider(1, false, 'fine').wake.visible).toBe(true);
  });
});
