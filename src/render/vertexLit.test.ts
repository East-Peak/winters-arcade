import { MeshLambertMaterial, ShaderLib, type WebGLProgramParametersWithUniforms } from 'three';
import { describe, expect, it } from 'vitest';
import { loadTrack } from '../track';
import { buildRoad } from './roadMesh';
import { vertexLit } from './vertexLit';

/** The shader three builds for a Lambert material, after the material's own edit of it. */
function compiled(material: MeshLambertMaterial): { vertex: string; fragment: string } {
  const shader = {
    vertexShader: ShaderLib.lambert.vertexShader,
    fragmentShader: ShaderLib.lambert.fragmentShader,
    uniforms: {},
  } as unknown as WebGLProgramParametersWithUniforms;
  material.onBeforeCompile(shader, null as never);
  return { vertex: shader.vertexShader, fragment: shader.fragmentShader };
}

describe('vertexLit', () => {
  it('lights in the vertex shader: the same sum of lights, taken once per vertex', () => {
    const { vertex } = compiled(vertexLit(new MeshLambertMaterial({ vertexColors: true })));
    expect(vertex).toContain('varying vec3 vLit');
    expect(vertex).toContain('getAmbientLightIrradiance');
    expect(vertex).toContain('getHemisphereLightIrradiance');
    expect(vertex).toContain('getDirectionalLightInfo');
    expect(vertex).toContain('#pragma unroll_loop_start');
  });

  it('leaves the fragment shader with one thing to do: draw the color it was given', () => {
    const { fragment } = compiled(vertexLit(new MeshLambertMaterial({ vertexColors: true })));
    expect(fragment).toContain('reflectedLight.indirectDiffuse += vLit;');
    for (const chunk of ['lights_fragment_begin', 'lights_fragment_maps', 'lights_fragment_end']) {
      expect(fragment).not.toContain(`#include <${chunk}>`);
    }
  });

  it('reads the facet normal from the vertex, not from screen derivatives', () => {
    const m = vertexLit(new MeshLambertMaterial({ vertexColors: true, flatShading: true }));
    expect(m.flatShading).toBe(false);
  });

  it('is its own shader program, apart from the plain Lambert one', () => {
    const [plain, lit] = [new MeshLambertMaterial(), vertexLit(new MeshLambertMaterial())];
    expect(lit.customProgramCacheKey()).not.toBe(plain.customProgramCacheKey());
  });
});

describe('the lit ground', () => {
  it('draws the road with vertex lighting', () => {
    const road = buildRoad(loadTrack('slice'), []);
    const asphalt = road.children.find((c) => c.name.startsWith('asphalt-')) as unknown as {
      material: MeshLambertMaterial;
    };
    expect(asphalt.material.customProgramCacheKey()).toBe(vertexLit.key);
  });
});
