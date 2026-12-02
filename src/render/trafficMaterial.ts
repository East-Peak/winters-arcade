import { MeshToonMaterial } from 'three';
import { material } from './riderRound';

let shared: MeshToonMaterial | null = null;

/**
 * The motorbike's toon material (the same two-tone step, so light falls the same way), changed in
 * one place: a vehicle vertex's `tint` says how much of the instance color it takes, 1 for paint,
 * 0 for glass, tires and lights. Instancing and vertex colors are as they were.
 */
export function trafficMaterial(): MeshToonMaterial {
  if (shared) return shared;
  const m = (material(1) as MeshToonMaterial).clone();
  m.name = 'traffic';
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float tint;')
      .replace(
        '#include <color_vertex>',
        `#include <color_vertex>
#if defined( USE_INSTANCING_COLOR ) && defined( USE_COLOR )
  vColor.rgb = mix( color.rgb, vColor.rgb, tint );
#endif`,
      );
  };
  m.customProgramCacheKey = () => 'traffic-tint';
  shared = m;
  return m;
}
