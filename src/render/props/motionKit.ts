import { BufferGeometry, Float32BufferAttribute, Quaternion, Vector3 } from 'three';
import { personFigure, type PersonPose } from '../personBody';
import { MOTION_NONE } from '../reaction';

/*
 * The `motion` attribute of a model (see motionMaterial.ts): a displacement per vertex and the kind of
 * motion that drives it. Built once for each model; the scene moves nothing per frame.
 */

const KIND_CHEER = 0;
const KIND_REACH = 1;
const KIND_CLOTH = 2;

const smooth = (x: number): number => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};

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

/** How much of the arm from `shoulder` to `hand` a point belongs to, 0 to 1 (the shoulder joint itself stays). */
function armWeight(v: Vector3, shoulder: Vector3, hand: Vector3): number {
  const axis = hand.clone().sub(shoulder);
  const length = axis.length() || 1;
  const t = v.clone().sub(shoulder).dot(axis) / (length * length);
  if (t < 0.02 || t > 1.25) return 0;
  const across = v.clone().sub(shoulder).addScaledVector(axis, -t).length();
  const near = 1 - smooth((across - 0.2 * length) / (0.14 * length));
  return near * smooth((t - 0.08) / 0.3);
}

const cache = new Map<string, BufferGeometry>();

/**
 * A person with the arms-up displacement: each arm swings about its shoulder to a cheer (up and a little out).
 * A leaning person keeps his hands on the barrier and only bounces.
 */
export function cheering(
  pose: PersonPose,
  shirt: number,
  bottle: number,
  top: number,
): BufferGeometry {
  const key = `cheer|${pose}|${shirt}|${bottle}|${top}`;
  let g = cache.get(key);
  if (g) return g;
  const { geometry, joints } = personFigure(pose, shirt, bottle, top);
  const swing: Quaternion[] = [];
  for (const i of [0, 1] as const) {
    const now = joints.hands[i].clone().sub(joints.shoulders[i]).normalize();
    const to = new Vector3(i === 0 ? -0.35 : 0.35, 1, -0.2).normalize();
    const axis = now.clone().cross(to);
    const q = new Quaternion();
    if (axis.length() < 0.3)
      q.setFromAxisAngle(new Vector3(1, 0, 0), Math.acos(Math.max(-1, Math.min(1, now.dot(to)))));
    else q.setFromUnitVectors(now, to);
    swing.push(q);
  }
  g = withMotion(geometry, KIND_CHEER, (v) => {
    if (pose === 'leaning') return new Vector3();
    let best: Vector3 | null = null;
    let bw = 0;
    for (const i of [0, 1] as const) {
      const w = armWeight(v, joints.shoulders[i], joints.hands[i]);
      if (w > bw) {
        bw = w;
        const rel = v.clone().sub(joints.shoulders[i]);
        best = rel.clone().applyQuaternion(swing[i]!).sub(rel).multiplyScalar(w);
      }
    }
    return best ?? new Vector3();
  });
  cache.set(key, g);
  return g;
}

/** A feed handler with the offering arm reaching out and up: the arm lengthens toward the lane. */
export function reaching(shirt: number, bottle: number, top: number): BufferGeometry {
  const key = `reach|${shirt}|${bottle}|${top}`;
  let g = cache.get(key);
  if (g) return g;
  const { geometry, joints } = personFigure('offering', shirt, bottle, top);
  g = withMotion(geometry, KIND_REACH, (v) => {
    for (const i of [0, 1] as const) {
      const w = armWeight(v, joints.shoulders[i], joints.hands[i]);
      if (w > 0) {
        const rel = v.clone().sub(joints.shoulders[i]);
        return rel.multiplyScalar(0.32 * w).add(new Vector3(0, 0.03 * w, -0.05 * w));
      }
    }
    return new Vector3();
  });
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
