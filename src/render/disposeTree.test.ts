import { BoxGeometry, Group, InstancedMesh, Mesh, MeshBasicMaterial, type Material } from 'three';
import { describe, expect, it } from 'vitest';
import { disposeTree } from './scene';

/** Counts the 'dispose' events a three object sends when it is let go. */
function watch(thing: {
  addEventListener: (type: 'dispose', fn: () => void) => void;
}): () => number {
  let n = 0;
  thing.addEventListener('dispose', () => n++);
  return () => n;
}

describe('letting go of a world', () => {
  it('lets go of an instanced mesh too, so its instance buffers do not outlive the world', () => {
    const root = new Group();
    const instanced = new InstancedMesh(new BoxGeometry(), new MeshBasicMaterial(), 4);
    root.add(instanced, new Mesh(new BoxGeometry(), new MeshBasicMaterial()));
    const instancesFreed = watch(instanced as unknown as Parameters<typeof watch>[0]);
    const geometryFreed = watch(instanced.geometry);
    disposeTree(root);
    expect(instancesFreed()).toBe(1);
    expect(geometryFreed()).toBe(1);
  });

  it('keeps a shared material (the sponsor atlas) for the next world, and frees the rest', () => {
    const root = new Group();
    const shared = new MeshBasicMaterial();
    shared.userData.shared = true;
    const own = new MeshBasicMaterial();
    root.add(
      new InstancedMesh(new BoxGeometry(), shared, 2),
      new InstancedMesh(new BoxGeometry(), own, 2),
    );
    const sharedFreed = watch(shared as Material as unknown as Parameters<typeof watch>[0]);
    const ownFreed = watch(own as Material as unknown as Parameters<typeof watch>[0]);
    disposeTree(root);
    expect(sharedFreed()).toBe(0);
    expect(ownFreed()).toBe(1);
  });
});
