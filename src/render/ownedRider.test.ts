import { Mesh, MeshToonMaterial } from 'three';
import { expect, it, vi } from 'vitest';
import { createRider } from './actors';
import { createOwnedRider } from './ownedRider';
import { DEFAULT_RACER, dressRacer, randomizeRacer } from './playerAppearance';

it('owns and disposes every preview resource exactly once without touching race caches', () => {
  const shared = createRider(0, false, 'round', 'toy');
  const sharedGeometry = new Set<unknown>();
  const sharedMaterial = new Set<unknown>();
  shared.root.traverse((n) => {
    if (n instanceof Mesh) {
      sharedGeometry.add(n.geometry);
      sharedMaterial.add(n.material);
    }
  });
  for (const racer of [DEFAULT_RACER, randomizeRacer(42), DEFAULT_RACER]) {
    const { kit, appearance } = dressRacer(racer, 'preview');
    const owned = createOwnedRider(kit, false, 'round', 'toy', appearance);
    const resources = new Set<{ dispose(): void }>();
    owned.actor.root.traverse((n) => {
      if (!(n instanceof Mesh)) return;
      expect(sharedGeometry.has(n.geometry)).toBe(false);
      resources.add(n.geometry);
      for (const m of Array.isArray(n.material) ? n.material : [n.material]) {
        expect(sharedMaterial.has(m)).toBe(false);
        resources.add(m);
        if (m instanceof MeshToonMaterial && m.gradientMap) resources.add(m.gradientMap);
      }
    });
    const spies = [...resources].map((r) => vi.spyOn(r, 'dispose'));
    owned.actor.pedal?.(1);
    owned.dispose();
    owned.dispose();
    spies.forEach((s) => expect(s).toHaveBeenCalledTimes(1));
  }
  const next = createRider(0, false, 'round', 'toy');
  expect((next.root.getObjectByName('frame') as Mesh).geometry).toBe(
    (shared.root.getObjectByName('frame') as Mesh).geometry,
  );
});

it('owns far-distance parts too, without leaving cosmetic variants in shared caches', async () => {
  const { farParts } = await import('./riderFar');
  const { kit, appearance } = dressRacer(DEFAULT_RACER, 'preview');
  const shared = createRider(kit, true, 'round', 'toy', appearance);
  const sharedFar = farParts(shared);
  const owned = createOwnedRider(kit, true, 'round', 'toy', appearance);
  const far = farParts(owned.actor);
  expect(far[0]!.geometry).not.toBe(sharedFar[0]!.geometry);
  const spies = [...new Set(far.map((p) => p.geometry))].map((g) => vi.spyOn(g, 'dispose'));
  owned.dispose();
  owned.dispose();
  spies.forEach((s) => expect(s).toHaveBeenCalledTimes(1));
});
