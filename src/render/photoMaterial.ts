import {
  DataTexture,
  LinearFilter,
  NearestFilter,
  RedFormat,
  SRGBColorSpace,
  Texture,
  UnsignedByteType,
  type MeshToonMaterial,
} from 'three';
import { HEAD_ATLAS } from './headAtlas.generated';
import { BACK_FULL, BACK_ZERO, CROWN_FADE, FRONT_FULL, FRONT_ZERO } from './photoHead';
import { DEFAULT_STYLE } from './look';
import { afterFirstFrame } from './motionMaterial';
import { material } from './riderRound';

/*
 * The riders' toon material with the friend's photographs painted on the vertices that carry them: a vertex
 * with `photoPos` (its place in the head's frame) takes the photographs' color, mixed by the weights, in place of its vertex color; every
 * other vertex is untouched. Lit by the same toon steps and fogged like the riders; nearest filtering, so it
 * pixelates with the canvas. The atlas is embedded in the bundle (headAtlas.generated.ts).
 */

let shared: MeshToonMaterial | null = null;
let ramp: DataTexture | null = null;

/**
 * The head's light: the riders' toon steps softened to a smooth ramp (from about 77% to full), because the photographs
 * carry their own baked light and a hard terminator across a curved face shows every facet of the mesh.
 */
function softGradient(): DataTexture {
  if (!ramp) {
    ramp = new DataTexture(new Uint8Array([196, 214, 236, 255]), 4, 1, RedFormat, UnsignedByteType);
    ramp.minFilter = LinearFilter;
    ramp.magFilter = LinearFilter;
    ramp.generateMipmaps = false;
    ramp.needsUpdate = true;
  }
  return ramp;
}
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
varying vec3 vPP;`;

const f = (n: number): string => n.toFixed(4);

const SAMPLE = `
uniform sampler2D uPhoto;
float photoSmooth( float a, float b, float x ) { float t = clamp( ( x - a ) / ( b - a ), 0.0, 1.0 ); return t * t * ( 3.0 - 2.0 * t ); }
vec4 photoCell( vec2 cell, vec2 uv ) {
  vec2 q = clamp( uv, vec2( 0.004 ), vec2( 0.996 ) );
  return texture2D( uPhoto, ( cell + q ) * 0.5 );
}`;

export function photoMaterial(): MeshToonMaterial {
  if (shared) return shared;
  const m = (material(DEFAULT_STYLE) as MeshToonMaterial).clone();
  m.name = 'photo';
  m.gradientMap = softGradient();
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uPhoto = { value: atlasTexture() };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nattribute vec3 photoPos;${COMMON}`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPP = photoPos;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>${COMMON}${SAMPLE}`)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
{
  if ( dot( vPP, vPP ) > 1e-8 ) {
    // Which views, from where this pixel lies round the head (see viewWeightsAt in photoHead.ts).
    float ang = atan( abs( vPP.x ), -vPP.z );
    float wf = 1.0 - photoSmooth( ${f(FRONT_FULL)}, ${f(FRONT_ZERO)}, ang );
    float wb = photoSmooth( ${f(BACK_ZERO)}, ${f(BACK_FULL)}, ang );
    float wsd = max( 0.0, 1.0 - wf - wb );
    float strength = 1.0 - photoSmooth( ${f(CROWN_FADE[0])}, ${f(CROWN_FADE[1])}, vPP.y );
    float wl = vPP.x < 0.0 ? wsd : 0.0;
    float wr = vPP.x < 0.0 ? 0.0 : wsd;
    float v = ( 0.13 - vPP.y ) / 0.30;
    vec4 fr = photoCell( vec2( 0.0, 0.0 ), vec2( ( 0.15 - vPP.x ) / 0.30, v ) );
    vec4 le = photoCell( vec2( 1.0, 0.0 ), vec2( ( vPP.z + 0.17 ) / 0.30, v ) );
    vec4 ri = photoCell( vec2( 0.0, 1.0 ), vec2( ( 0.13 - vPP.z ) / 0.30, v ) );
    vec4 bk = photoCell( vec2( 1.0, 1.0 ), vec2( ( vPP.x + 0.15 ) / 0.30, v ) );
    float aF = fr.a * wf;
    float aL = le.a * wl;
    float aR = ri.a * wr;
    float aB = bk.a * wb;
    float a = aF + aL + aR + aB;
    if ( a > 0.0001 ) {
      vec3 rgb = ( fr.rgb * aF + le.rgb * aL + ri.rgb * aR + bk.rgb * aB ) / a;
      diffuseColor.rgb = mix( diffuseColor.rgb, rgb, clamp( a, 0.0, 1.0 ) * strength );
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
