import { type MeshToonMaterial, Vector2, Vector4 } from 'three';
import { DEFAULT_STYLE } from './look';
import { CHEER, REACH, type ReactionWindow } from './reaction';
import { material } from './riderRound';

/*
 * The riders' own material with a few vertices that move, driven from the frame clock on the GPU (no
 * extra draw call, no per-frame allocation). A vertex with a `motion` attribute (x, y, z, kind * 10 +
 * phase) carries a displacement; its kind says what drives it:
 *   0  a spectator: the displacement is the arms up, weighed by how near the rider is, with a bounce;
 *   1  a feed handler: the displacement is the arm reaching, weighed the same way;
 *   2  cloth: the displacement swings both ways slowly (bunting, a banner, the washing);
 *   3  a watcher (a cow): the displacement is the head turned toward the rider, weighed like a spectator's, no bounce;
 *   9  nothing.
 */

/** The shared uniforms: the player's place and the frame clock, the road's direction. Set in place each frame. */
export const motionUniforms = {
  /** x, y, z of the player; w is the clock (s). */
  uPlayer: { value: new Vector4() },
  /** The road's direction at the player, on the ground (x, z). */
  uForward: { value: new Vector2(0, -1) },
};

const win = (w: ReactionWindow): string =>
  `react(ahead, side, ${w.from.toFixed(1)}, ${w.full.toFixed(1)}, ${w.hold.toFixed(1)}, ${w.until.toFixed(1)}, ${w.lateral.toFixed(1)})`;

let shared: MeshToonMaterial | null = null;

/** The toon material of the people and props, with the `motion` attribute. */
export function motionMaterial(): MeshToonMaterial {
  if (shared) return shared;
  const m = (material(DEFAULT_STYLE) as MeshToonMaterial).clone();
  m.name = 'motion';
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uPlayer = motionUniforms.uPlayer;
    shader.uniforms.uForward = motionUniforms.uForward;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute vec4 motion;
uniform vec4 uPlayer;
uniform vec2 uForward;
float smooth01( float x ) { float t = clamp( x, 0.0, 1.0 ); return t * t * ( 3.0 - 2.0 * t ); }
float react( float ahead, float side, float from, float full, float hold, float until, float lateral ) {
  float up = smooth01( ( from - ahead ) / ( from - full ) );
  float down = smooth01( ( ahead - until ) / ( hold - until ) );
  float off = 1.0 - smooth01( ( abs( side ) - lateral * 0.8 ) / ( lateral * 0.2 ) );
  return min( up, down ) * off;
}`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
{
  float kind = floor( motion.w / 10.0 );
  float phase = motion.w - kind * 10.0;
  if ( kind < 3.5 ) {
    vec3 wp = ( modelMatrix * vec4( position, 1.0 ) ).xyz;
    vec2 rel = wp.xz - uPlayer.xz;
    float ahead = dot( rel, uForward );
    float side = rel.x * uForward.y - rel.y * uForward.x;
    if ( kind < 0.5 ) {
      float w = ${win(CHEER)};
      transformed += motion.xyz * w;
      transformed.y += abs( sin( uPlayer.w * 9.0 + phase ) ) * 0.06 * w;
    } else if ( kind < 1.5 ) {
      float w = ${win(REACH)};
      transformed += motion.xyz * w;
    } else if ( kind < 2.5 ) {
      transformed += motion.xyz * sin( uPlayer.w * 1.7 + phase );
    } else {
      float w = ${win(CHEER)};
      transformed += motion.xyz * w;
    }
  }
}`,
      );
  };
  m.customProgramCacheKey = () => 'motion-people';
  shared = m;
  return m;
}

/** Called each frame: the player's place on the ground, the road's direction, and the clock. */
export function setMotion(
  time: number,
  x: number,
  y: number,
  z: number,
  fx: number,
  fz: number,
): void {
  motionUniforms.uPlayer.value.set(x, y, z, time);
  const n = Math.hypot(fx, fz) || 1;
  motionUniforms.uForward.value.set(fx / n, fz / n);
}

/*
 * The motion material is a second shader program: compiling it is a cost the first frame should not pay. Meshes
 * that want it keep the plain toon until the scene has drawn once (`enableMotion`), then take it.
 */
let enabled = false;
const waiting: (() => void)[] = [];

/** Runs `fn` now, or once the first frame has been drawn (the scene calls `enableMotion` after it). */
export function afterFirstFrame(fn: () => void): void {
  if (enabled) fn();
  else waiting.push(fn);
}

/** Gives `mesh` the motion material now, or once the first frame has been drawn. */
export function useMotion(mesh: { material: unknown }): void {
  afterFirstFrame(() => {
    mesh.material = motionMaterial();
  });
}

/** Called by the scene after its first frame: the meshes that waited take the motion material. */
export function enableMotion(): void {
  if (enabled) return;
  enabled = true;
  for (const fn of waiting.splice(0)) fn();
}
