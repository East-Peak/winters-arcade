import { toWorld } from '../track/query';
import type { Track } from '../track/types';
import { type MeshToonMaterial, Vector2, Vector4 } from 'three';
import { DEFAULT_STYLE } from './look';
import { CHEER, CLAP_RATE, WAVE_RATE, REACH, type ReactionWindow } from './reaction';
import { material } from './riderRound';

/*
 * The riders' own material with a few vertices that move, driven from the frame clock on the GPU (no
 * extra draw call, no per-frame allocation). A vertex with a `motion` attribute (x, y, z, kind * 10 +
 * phase) moves by its kind:
 *   0  a spectator: the part turns about the pivot (x, y, z) by its `motionTurn` (axis times angle), weighed
 *      by how near the rider is to that pivot, and the whole figure bounces;
 *   1  a feed handler: the part turns the same way, weighed by the reach window;
 *   2  cloth: (x, y, z) is a displacement that swings both ways slowly (bunting, a banner, the washing);
 *   3  a watcher (a cow): the displacement is the head turned toward the rider, weighed like a spectator's;
 *   4  a clapper: the arms turn about their shoulders like a spectator's, weighed the same, but part and
 *      meet on the clock (a clap), and the body does not bounce;
 *   9  nothing.
 * A turned part keeps its shape at every weight (an arm swings, it does not stretch), and its normals turn
 * with it.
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
attribute vec3 motionTurn;
uniform vec4 uPlayer;
uniform vec2 uForward;
float smooth01( float x ) { float t = clamp( x, 0.0, 1.0 ); return t * t * ( 3.0 - 2.0 * t ); }
float react( float ahead, float side, float from, float full, float hold, float until, float lateral ) {
  float up = smooth01( ( from - ahead ) / ( from - full ) );
  float down = smooth01( ( ahead - until ) / ( hold - until ) );
  float off = 1.0 - smooth01( ( abs( side ) - lateral * 0.8 ) / ( lateral * 0.2 ) );
  return min( up, down ) * off;
}
vec3 turnAbout( vec3 p, vec3 axis, float angle ) {
  float c = cos( angle );
  return p * c + cross( axis, p ) * sin( angle ) + axis * dot( axis, p ) * ( 1.0 - c );
}
float mWeight( vec3 at, float kind ) {
  vec3 wp = ( modelMatrix * vec4( at, 1.0 ) ).xyz;
  vec2 rel = wp.xz - uPlayer.xz;
  float ahead = dot( rel, uForward );
  float side = rel.x * uForward.y - rel.y * uForward.x;
  return kind < 0.5 ? ${win(CHEER)} : ${win(REACH)};
}`,
      )
      .replace(
        '#include <beginnormal_vertex>',
        `#include <beginnormal_vertex>
float mKind = floor( motion.w / 10.0 );
float mPhase = motion.w - mKind * 10.0;
float mW = 0.0;
float mAngle = 0.0;
vec3 mAxis = vec3( 0.0, 1.0, 0.0 );
bool mTurns = mKind < 1.5 || ( mKind > 3.5 && mKind < 5.5 );
if ( mTurns ) {
  mW = mWeight( motion.xyz, mKind < 1.5 ? mKind : 0.0 );
  float turn = length( motionTurn );
  if ( turn > 1e-5 ) {
    mAxis = motionTurn / turn;
    float clap = mKind > 3.5 ? 0.5 - 0.5 * cos( uPlayer.w * ( mKind > 4.5 ? ${WAVE_RATE.toFixed(1)} : ${CLAP_RATE.toFixed(1)} ) + mPhase ) : 1.0;
    mAngle = turn * mW * clap;
    objectNormal = turnAbout( objectNormal, mAxis, mAngle );
  }
}`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
if ( mTurns ) {
  transformed = motion.xyz + turnAbout( transformed - motion.xyz, mAxis, mAngle );
  if ( mKind < 0.5 ) transformed.y += abs( sin( uPlayer.w * 9.0 + mPhase ) ) * 0.06 * mW;
} else if ( mKind < 2.5 ) {
  transformed += motion.xyz * sin( uPlayer.w * 1.7 + mPhase );
} else if ( mKind < 3.5 ) {
  transformed += motion.xyz * mWeight( position, 0.0 );
}`,
      );
  };
  m.customProgramCacheKey = () => 'motion-people-turn';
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

/** Crowd reactions follow the approaching rider, never the cinematic camera's heading. */
export function setRoadMotion(track: Track, s: number, d: number, time: number): void {
  const p = toWorld(track, s, d);
  setMotion(time, p.x, p.y, p.z, Math.sin(p.heading), -Math.cos(p.heading));
}
