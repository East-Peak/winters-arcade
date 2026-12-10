import { BufferGeometry, Float32BufferAttribute, Quaternion, Vector3 } from 'three';
import { AVERAGE, personFigure, type PersonPose, type Physique } from '../personBody';
import {
  MOTION_CHEER,
  MOTION_CLAP,
  MOTION_WAVE,
  MOTION_NONE,
  MOTION_REACH,
  TURNS,
} from '../reaction';

/*
 * The `motion` attribute of a model (see motionMaterial.ts): per vertex, the kind of motion that drives it
 * and either a displacement (cloth, a cow's head) or the pivot a part turns about, with its turn in
 * `motionTurn` (a person's arm). Built once for each model; the scene moves nothing per frame.
 */

const KIND_CLOTH = 2;

/** A copy of `g` with a `motion` attribute from `delta` (null: this vertex stays). */
export function withMotion(
  g: BufferGeometry,
  kind: number,
  delta: (v: Vector3, i: number) => Vector3 | null,
  phase: number | ((v: Vector3) => number) = 0,
): BufferGeometry {
  const out = g.clone();
  const p = g.getAttribute('position');
  const data = new Float32Array(p.count * 4);
  const v = new Vector3();
  for (let i = 0; i < p.count; i++) {
    const d = delta(v.set(p.getX(i), p.getY(i), p.getZ(i)), i);
    const ph = typeof phase === 'number' ? phase : phase(v);
    data.set(d ? [d.x, d.y, d.z, kind * 10 + ph] : [0, 0, 0, MOTION_NONE * 10], i * 4);
  }
  out.setAttribute('motion', new Float32BufferAttribute(data, 4));
  return out;
}

/** One part that turns: its vertices, the pivot it turns about and its full turn (axis times angle). */
export interface Turn {
  readonly range: readonly [number, number];
  readonly pivot: Vector3;
  readonly turn: Vector3;
}

/**
 * A copy of `g` that turns: every vertex carries the kind and a pivot in `motion`, and its turn in
 * `motionTurn`. The `turns` parts swing whole about their pivots; every other vertex has no turn and its
 * pivot at the figure's feet (so a cheering person's body bounces with the weight his feet are at).
 */
export function withTurns(g: BufferGeometry, kind: number, turns: readonly Turn[]): BufferGeometry {
  const out = g.clone();
  const count = g.getAttribute('position').count;
  const motion = new Float32Array(count * 4);
  const turn = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) motion[i * 4 + 3] = kind * 10;
  for (const t of turns) {
    for (let i = t.range[0]; i < t.range[1]; i++) {
      motion.set([t.pivot.x, t.pivot.y, t.pivot.z, kind * 10], i * 4);
      turn.set([t.turn.x, t.turn.y, t.turn.z], i * 3);
    }
  }
  out.setAttribute('motion', new Float32BufferAttribute(motion, 4));
  out.setAttribute('motionTurn', new Float32BufferAttribute(turn, 3));
  return out;
}

/**
 * The positions of a turning geometry at weight `w` (0 at rest, 1 the whole reaction), as the shader puts
 * them, without the bounce: for the tests and the cast sheet's numbers. `open` is where a clapper's clap
 * is on the clock (0 hands together, 1 apart).
 */
export function posedAt(g: BufferGeometry, w: number, open = 1): Float32Array {
  const p = g.getAttribute('position');
  const m = g.getAttribute('motion');
  const t = g.getAttribute('motionTurn');
  const out = new Float32Array(p.count * 3);
  const v = new Vector3();
  const pivot = new Vector3();
  const axis = new Vector3();
  const q = new Quaternion();
  for (let i = 0; i < p.count; i++) {
    v.set(p.getX(i), p.getY(i), p.getZ(i));
    const kind = Math.floor(m.getW(i) / 10);
    if (TURNS(kind) && t) {
      axis.set(t.getX(i), t.getY(i), t.getZ(i));
      const angle = axis.length() * w * (kind === MOTION_CLAP || kind === MOTION_WAVE ? open : 1);
      if (angle > 0) {
        pivot.set(m.getX(i), m.getY(i), m.getZ(i));
        q.setFromAxisAngle(axis.normalize(), angle);
        v.sub(pivot).applyQuaternion(q).add(pivot);
      }
    }
    out.set([v.x, v.y, v.z], i * 3);
  }
  return out;
}

/** The turn (axis times angle) that swings the direction `from` to `to`; sideways about z when they are opposite. */
function swing(from: Vector3, to: Vector3, side: number): Vector3 {
  const a = from.clone().normalize();
  const b = to.clone().normalize();
  const angle = Math.acos(Math.max(-1, Math.min(1, a.dot(b))));
  const axis = a.clone().cross(b);
  if (axis.length() < 0.05) axis.set(0, 0, side);
  return axis.normalize().multiplyScalar(angle);
}

const cache = new Map<string, BufferGeometry>();

/** How far apart a clapper's hands go between claps, figure meters (life size). */
const CLAP_GAP = 0.175;

/**
 * A person who cheers as a rider comes: each arm swings whole about its shoulder until the hand is up
 * over his head (up and a little out). A clapper claps at his chest instead, and a leaning man keeps his
 * hands on the barrier without lifting off its support.
 */
export function cheering(
  pose: PersonPose,
  shirt: number,
  bottle: number,
  top: number,
  physique: Physique = AVERAGE,
  height = 1,
): BufferGeometry {
  const key = `cheer|${pose}|${shirt}|${bottle}|${top}|${physique.name}|${height}`;
  let g = cache.get(key);
  if (g) return g;
  const { geometry, joints } = personFigure(pose, shirt, bottle, top, false, physique, height);
  if (pose === 'clapping') {
    // A clapper claps where his hands are, at his chest: each arm swings out about its shoulder until the
    // hands are 17.5 cm apart, and back, on the clock.
    const claps: Turn[] = ([0, 1] as const).map((i) => {
      const side = i === 0 ? -1 : 1;
      const now = joints.hands[i].clone().sub(joints.shoulders[i]);
      const apart = now
        .clone()
        .add(new Vector3(side * CLAP_GAP * 0.5, 0, 0))
        .setLength(now.length());
      return { range: joints.arms[i], pivot: joints.shoulders[i], turn: swing(now, apart, side) };
    });
    g = withTurns(geometry, MOTION_CLAP, claps);
    cache.set(key, g);
    return g;
  }
  if (pose === 'leaning') {
    // A small nod on the existing clap clock: the planted body and supported arms stay fixed.
    g = withTurns(geometry, MOTION_CLAP, [
      {
        range: joints.surfaces.head,
        pivot: joints.head,
        turn: new Vector3(0.04, 0, 0),
      },
    ]);
  } else {
    const turns: Turn[] = ([0, 1] as const).map((i) => {
      const side = i === 0 ? -1 : 1;
      const now = joints.hands[i].clone().sub(joints.shoulders[i]);
      const to = new Vector3(side * 0.35, 1, -0.2);
      return { range: joints.arms[i], pivot: joints.shoulders[i], turn: swing(now, to, side) };
    });
    g = withTurns(geometry, MOTION_CHEER, turns);
  }
  cache.set(key, g);
  return g;
}

const REACH_DIRECTION = new Vector3(0.12, -0.15, -1).normalize();

/** Full hand-up endpoint in figure space, shared by placement and the animated arm. */
export function reachingHand(shirt: number, physique: Physique = AVERAGE): Vector3 {
  const { joints } = personFigure('offering', shirt, 0, 1.1, false, physique);
  const shoulder = joints.shoulders[1];
  return shoulder.clone().addScaledVector(REACH_DIRECTION, joints.hands[1].distanceTo(shoulder));
}

/** A feed handler who reaches as a rider comes: the offering arm swings out and up toward the lane, bottle and all. */
export function reaching(
  shirt: number,
  bottle: number,
  top: number,
  physique: Physique = AVERAGE,
): BufferGeometry {
  const key = `reach|${shirt}|${bottle}|${top}|${physique.name}`;
  let g = cache.get(key);
  if (g) return g;
  const { geometry, joints } = personFigure('offering', shirt, bottle, top, false, physique);
  const now = joints.hands[1].clone().sub(joints.shoulders[1]);
  g = withTurns(geometry, MOTION_REACH, [
    {
      range: joints.arms[1],
      pivot: joints.shoulders[1],
      turn: swing(now, REACH_DIRECTION, 1),
    },
  ]);
  cache.set(key, g);
  return g;
}

/** Cloth: a slow swing along `direction`, as much as `amplitude` (metres), where `weight` says (0 at the supports). */
export function swaying(
  g: BufferGeometry,
  weight: (v: Vector3) => number,
  direction: Vector3,
  amplitude: number,
  phase = 0,
): BufferGeometry {
  return withMotion(
    g,
    KIND_CLOTH,
    (v) => {
      const w = weight(v);
      return w > 0 ? direction.clone().multiplyScalar(amplitude * w) : null;
    },
    phase,
  );
}
