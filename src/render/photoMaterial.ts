import { NearestFilter, SRGBColorSpace, Texture, type MeshToonMaterial } from 'three';
import { HEAD_ATLAS } from './headAtlas.generated';
import { DEFAULT_STYLE } from './look';
import { afterFirstFrame } from './motionMaterial';
import { material } from './riderRound';

/*
 * The riders' toon material with the friend's photographs painted on the vertices that carry them: a vertex
 * with `photoW` (the weights of the front, left profile, right profile and back views) and `photoPos` (its place
 * in the head's frame) takes the photographs' color, mixed by the weights, in place of its vertex color; every
 * other vertex is untouched. Lit by the same toon steps and fogged like the riders; nearest filtering, so it
 * pixelates with the canvas. The atlas is embedded in the bundle (headAtlas.generated.ts).
 */

let shared: MeshToonMaterial | null = null;
let atlas: Texture | null = null;

/** The atlas texture: decoded from its data URL (a moment after the page starts; the head is skin colored until then). */
function atlasTexture(): Texture {
  if (atlas) return atlas;
  const texture = new Texture();
  texture.magFilter = NearestFilter;
  texture.minFilter = NearestFilter;
  texture.generateMipmaps = false;
  texture.flipY = false;
  texture.colorSpace = SRGBColorSpace;
  if (typeof Image !== 'undefined') {
    const image = new Image();
    image.onload = () => {
      texture.image = image;
      texture.needsUpdate = true;
    };
    image.src = HEAD_ATLAS;
  }
  atlas = texture;
  return texture;
}

const COMMON = `
varying vec4 vPW;
varying vec3 vPP;`;

const SAMPLE = `
uniform sampler2D uPhoto;
vec4 photoCell( vec2 cell, vec2 uv ) {
  vec2 q = clamp( uv, vec2( 0.004 ), vec2( 0.996 ) );
  return texture2D( uPhoto, ( cell + q ) * 0.5 );
}`;

export function photoMaterial(): MeshToonMaterial {
  if (shared) return shared;
  const m = (material(DEFAULT_STYLE) as MeshToonMaterial).clone();
  m.name = 'photo';
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uPhoto = { value: atlasTexture() };
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>\nattribute vec4 photoW;\nattribute vec3 photoPos;${COMMON}`,
      )
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvPW = photoW;\nvPP = photoPos;',
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>${COMMON}${SAMPLE}`)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
{
  float ws = vPW.x + vPW.y + vPW.z + vPW.w;
  if ( ws > 0.001 ) {
    float v = ( 0.13 - vPP.y ) / 0.30;
    vec4 f = photoCell( vec2( 0.0, 0.0 ), vec2( ( 0.15 - vPP.x ) / 0.30, v ) );
    vec4 l = photoCell( vec2( 1.0, 0.0 ), vec2( ( vPP.z + 0.17 ) / 0.30, v ) );
    vec4 r = photoCell( vec2( 0.0, 1.0 ), vec2( ( 0.13 - vPP.z ) / 0.30, v ) );
    vec4 b = photoCell( vec2( 1.0, 1.0 ), vec2( ( vPP.x + 0.15 ) / 0.30, v ) );
    float aF = f.a * vPW.x;
    float aL = l.a * vPW.y;
    float aR = r.a * vPW.z;
    float aB = b.a * vPW.w;
    float a = aF + aL + aR + aB;
    if ( a > 0.0001 ) {
      vec3 rgb = ( f.rgb * aF + l.rgb * aL + r.rgb * aR + b.rgb * aB ) / a;
      diffuseColor.rgb = mix( diffuseColor.rgb, rgb, clamp( a / max( ws, 0.0001 ), 0.0, 1.0 ) * clamp( ws, 0.0, 1.0 ) );
    }
  }
}`,
      );
  };
  m.customProgramCacheKey = () => 'photo-head';
  shared = m;
  return m;
}

/** Gives `mesh` the photo material once the first frame is drawn (a third shader program the first frame does not compile). */
export function usePhoto(mesh: { material: unknown }): void {
  afterFirstFrame(() => {
    mesh.material = photoMaterial();
  });
}
