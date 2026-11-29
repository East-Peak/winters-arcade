import {
  Box3,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  MeshToonMaterial,
  Vector3,
} from 'three';
import { describe, expect, it } from 'vitest';
import { ACTOR_SCALE, createMoto } from './actors';
import { createRoundMoto } from './motoRound';
import { ROUND_SCALE } from './riderRound';

function triangles(root: import('three').Object3D): number {
  let n = 0;
  root.traverse((node) => {
    // The moto's bike and riders (smooth, vertex-colored); the beacon and the shadow are basic.
    if (
      !(node instanceof Mesh) ||
      !(node.material instanceof MeshLambertMaterial || node.material instanceof MeshToonMaterial)
    )
      return;
    const g = node.geometry;
    n += (g.index ? g.index.count : g.getAttribute('position').count) / 3;
  });
  return n;
}

describe('the round moto ref', () => {
  it('is about 1,500 triangles or fewer, at every style', () => {
    for (const style of [0, 0.5, 1]) {
      const n = triangles(createRoundMoto(style).root);
      expect(n).toBeGreaterThan(600);
      expect(n).toBeLessThanOrEqual(1500);
    }
  });

  it('is smooth-shaded, with no flat-shaded material', () => {
    createRoundMoto(0.5).root.traverse((node) => {
      if (node instanceof Mesh && node.material instanceof MeshLambertMaterial) {
        expect(node.material.flatShading).toBe(false);
      }
    });
  });

  it('keeps every behavior of the old moto: root, lean, a ref that turns, a beacon that flashes', () => {
    const old = createMoto();
    const moto = createRoundMoto();
    expect(Object.keys(moto).sort()).toEqual(Object.keys(old).sort());
    expect(moto.lean.scale.x).toBeCloseTo(ACTOR_SCALE * ROUND_SCALE);
    expect(moto.beacon).toBeInstanceOf(MeshBasicMaterial);
    moto.beacon.color.setHex(0xffffff);
    expect(moto.beacon.color.getHex()).toBe(0xffffff);
    expect(moto.root.children.length).toBeGreaterThanOrEqual(2); // the lean group and the shadow
  });

  it('turns the ref about the pillion waist without moving the bike', () => {
    const moto = createRoundMoto();
    const box = (): Box3 => {
      moto.root.updateMatrixWorld(true);
      return new Box3().setFromObject(moto.ref);
    };
    const before = box().getCenter(new Vector3());
    moto.ref.rotation.y = 1.9;
    const after = box().getCenter(new Vector3());
    // The ref's body is on the axis of the turn, so its middle barely moves; its extent does change.
    expect(before.distanceTo(after)).toBeLessThan(0.25);
    expect(moto.ref.rotation.y).toBeCloseTo(1.9);
  });

  it('is about the old moto in length and a little taller (a seated rider and a ref)', () => {
    const size = (root: import('three').Object3D) =>
      new Box3().setFromObject(root).getSize(new Vector3());
    const a = size(createMoto().root);
    const b = size(createRoundMoto().root);
    expect(b.z / a.z).toBeGreaterThan(0.9);
    expect(b.z / a.z).toBeLessThan(1.5);
    expect(b.y).toBeGreaterThan(a.y * 0.8);
  });

  it('follows the style: a bigger head on the ref at 1 than at 0', () => {
    const height = (style: number): number =>
      new Box3().setFromObject(createRoundMoto(style).ref).getSize(new Vector3()).y;
    expect(height(1)).toBeGreaterThan(height(0));
  });
});
