import { Mesh, MeshLambertMaterial, MeshToonMaterial, type Object3D } from 'three';
import { describe, expect, it, vi } from 'vitest';

/** The meshes under `root`, by name (the first of each). */
function meshes(root: Object3D): Map<string, Mesh> {
  const out = new Map<string, Mesh>();
  root.traverse((n) => {
    if (n instanceof Mesh && n.name && !out.has(n.name)) out.set(n.name, n);
  });
  return out;
}

/** A fresh copy of the modules, so the shared caches start empty. */
async function fresh() {
  vi.resetModules();
  const actors = await import('./actors');
  const lump = await import('./lump');
  return { createRider: actors.createRider, Lump: lump.Lump };
}

describe('round riders share what is the same on every rider', () => {
  it('shares one material per kind: every mesh of two riders at a style uses the same few', async () => {
    const { createRider } = await fresh();
    const mats = new Set<unknown>();
    for (const i of [0, 1, 2, 3]) {
      createRider(i, i === 0, 'round', 0.5).root.traverse((n) => {
        if (
          n instanceof Mesh &&
          (n.material instanceof MeshToonMaterial || n.material instanceof MeshLambertMaterial)
        )
          mats.add(n.material);
      });
    }
    // Single-sided and double-sided, nothing more.
    expect(mats.size).toBeLessThanOrEqual(2);
  });

  it('shares the geometry of the bike and the limbs between riders, but not the kit-colored body', async () => {
    const { createRider } = await fresh();
    const a = meshes(createRider(0, true, 'round', 0.5).root);
    const b = meshes(createRider(1, false, 'round', 0.5).root);
    for (const name of ['frame', 'crank', 'chain', 'tire', 'hub', 'spokes', 'pedal', 'cradle']) {
      expect(a.get(name)!.geometry, name).toBe(b.get(name)!.geometry);
    }
    expect(a.get('body')!.geometry).not.toBe(b.get('body')!.geometry);
    expect(Array.from(a.get('body')!.geometry.getAttribute('color').array)).not.toEqual(
      Array.from(b.get('body')!.geometry.getAttribute('color').array),
    );
  });

  it('does not share across styles: Life and Toy keep their own proportions', async () => {
    const { createRider } = await fresh();
    const life = meshes(createRider(0, true, 'round', 0).root);
    const toy = meshes(createRider(0, true, 'round', 1).root);
    expect(life.get('frame')!.geometry).not.toBe(toy.get('frame')!.geometry);
  });

  it('lofts each shared part once: six riders cost little more than one', async () => {
    const { createRider, Lump } = await fresh();
    const loft = vi.spyOn(Lump.prototype, 'loft');
    createRider(0, true, 'round', 0.5);
    const one = loft.mock.calls.length;
    for (let i = 1; i < 6; i++) createRider(i, false, 'round', 0.5);
    const six = loft.mock.calls.length;
    expect(one).toBeGreaterThan(50);
    expect(six).toBeLessThan(one * 2.2);
  });
});
