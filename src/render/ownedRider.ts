import { farParts } from './riderFar';
import { mergeStatic } from './mergeStatic';
import { Mesh, Texture, type Material } from 'three';
import { createRider } from './actors';
import { isolatedRiderResources } from './riderRound';

/** A real game rider whose resources can be released without invalidating another rider. */
export function createOwnedRider(...args: Parameters<typeof createRider>) {
  const resources = new Set<{ dispose(): void }>();
  const actor = isolatedRiderResources(() => {
    const rider = createRider(...args);
    // The player may enter far LOD in the flyby. Build its parts inside the same
    // private scope; the ordinary cast keeps its shared, persistent far geometry.
    if (args[1] && rider.rig) for (const part of farParts(rider)) resources.add(part.geometry);
    return rider;
  });
  const collect = (): void =>
    actor.root.traverse((node) => {
      if (!(node instanceof Mesh)) return;
      resources.add(node.geometry);
      const materials: Material[] = Array.isArray(node.material) ? node.material : [node.material];
      for (const material of materials) {
        resources.add(material);
        for (const value of Object.values(material))
          if (value instanceof Texture) resources.add(value);
      }
    });
  collect();
  mergeStatic(actor.root, false);
  collect();
  let disposed = false;
  return {
    actor,
    dispose(): void {
      if (disposed) return;
      disposed = true;
      resources.forEach((r) => r.dispose());
      resources.clear();
      actor.root.removeFromParent();
    },
  };
}
