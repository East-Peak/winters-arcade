import type { MeshLambertMaterial } from 'three';

/*
 * The ground, the road and the props are faceted: every face owns its vertices and its one normal, and
 * the lights are a sun and a hemisphere, which see nothing but the normal. So the light on a face is
 * the same at every pixel of it, and taking it once per vertex gives exactly the picture taking it at
 * every pixel does, for a fraction of the work (a phone's picture is a million and a half pixels and
 * a few thousand vertices). The sum is three's own: the ambient light, the hemisphere and the sun,
 * times the surface (the material's color and the vertex's), over pi: one color to carry to the pixel.
 */

const KEY = 'vertex-lit';

const LIGHT = /* glsl */ `
	vec3 litNormal = normalize( transformedNormal );
	vec3 litIrradiance = getAmbientLightIrradiance( ambientLightColor );
	#if NUM_HEMI_LIGHTS > 0
	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_HEMI_LIGHTS; i ++ ) {
		litIrradiance += getHemisphereLightIrradiance( hemisphereLights[ i ], litNormal );
	}
	#pragma unroll_loop_end
	#endif
	#if NUM_DIR_LIGHTS > 0
	IncidentLight litLight;
	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_DIR_LIGHTS; i ++ ) {
		getDirectionalLightInfo( directionalLights[ i ], litLight );
		litIrradiance += saturate( dot( litNormal, litLight.direction ) ) * litLight.color;
	}
	#pragma unroll_loop_end
	#endif
	vec3 litSurface = diffuse;
	#ifdef USE_COLOR
	litSurface *= color.rgb;
	#endif
	vLit = litSurface * litIrradiance * RECIPROCAL_PI;
`;

/**
 * The Lambert material lit at its vertices. Only for meshes whose faces have one normal each (the
 * `MeshBuilder`'s): a smooth mesh would be lit a little differently. Changes the material in place.
 */
export function vertexLit<M extends MeshLambertMaterial>(material: M): M {
  // The facet's normal comes with its vertices (the builder computes it per face).
  material.flatShading = false;
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\n#include <lights_pars_begin>\nuniform vec3 diffuse;\nvarying vec3 vLit;',
      )
      .replace('#include <fog_vertex>', `#include <fog_vertex>\n${LIGHT}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLit;')
      .replace('#include <lights_fragment_begin>', 'reflectedLight.indirectDiffuse += vLit;')
      .replace('#include <lights_fragment_maps>', '')
      .replace('#include <lights_fragment_end>', '');
  };
  material.customProgramCacheKey = () => KEY;
  material.needsUpdate = true;
  return material;
}

vertexLit.key = KEY;
