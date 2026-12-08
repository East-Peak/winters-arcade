import {
  CanvasTexture,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  NearestFilter,
  PlaneGeometry,
  SRGBColorSpace,
  Box3,
  Vector3,
  type Object3D,
  type PerspectiveCamera,
} from 'three';
import type { RiderActor } from './actors';
import { solveArm, type Vec3 } from './legIk';
import { MeshBuilder } from './meshBuilder';
import { PALETTE } from './palette';
import { buildWall, WALL } from './podiumWall';
import type { Roster } from '../track/courses/sponsors';
import { FOREARM, quatFromDown, SHOULDER, UPPER_ARM } from './riderRound';

/*
 * The finish-line podium, in the scene: three boxes on a strip of red carpet, the riders of the
 * race standing on them in their own kits, and a camera set down the road from them with the
 * finish gantry behind it (so the lettering is never in the picture). Render only: the page
 * hands the scene the places, and the scene stands the riders up, from the models it already has.
 *
 * Podium space: x to the right as the camera sees it, y up, z toward the camera (a rider's front
 * is -z, the way the models face).
 */

/** The strips of the podium, 2nd left, 1st in the middle, 3rd right (as the camera sees them). */
export interface PodiumPlan {
  readonly place: 1 | 2 | 3;
  readonly x: number;
  /** Height of the box's top, metres. */
  readonly top: number;
  readonly width: number;
  readonly depth: number;
}

const BOX = { width: 2.3, depth: 1.9, gap: 0.2 } as const;
const STEP = BOX.width + BOX.gap;

export const PODIUM_TOP = 1.5;

export function podiumPlan(): readonly PodiumPlan[] {
  const at = (place: 1 | 2 | 3, x: number, top: number): PodiumPlan => ({
    place,
    x,
    top,
    width: BOX.width,
    depth: BOX.depth,
  });
  return [at(2, -STEP, 1.05), at(1, 0, PODIUM_TOP), at(3, STEP, 0.72)];
}

/** What a rider does up there: the winner cheers, the others wave, anyone else just stands. */
export type Mood = 'cheer' | 'wave' | 'idle';

export const moodFor = (place: number): Mood => (place === 1 ? 'cheer' : 'wave');

/** The part of the screen the podium has: its centre and how much of each side it may fill, 0 to 1. */
export interface Framing {
  readonly centre: { readonly x: number; readonly y: number };
  readonly width: number;
  readonly height: number;
}

/** The whole screen, for the first beat, with no card over it. */
export const WHOLE: Framing = { centre: { x: 0.5, y: 0.45 }, width: 0.9, height: 0.82 };

/**
 * Where the podium stands once the prize card is up: a wide screen has the card on the right
 * (the podium on the left of it), a tall one has the card below (the podium above it).
 */
export function podiumFraming(aspect: number): Framing {
  return aspect >= 1.15
    ? { centre: { x: 0.3, y: 0.45 }, width: 0.54, height: 0.8 }
    : { centre: { x: 0.5, y: 0.3 }, width: 0.92, height: 0.5 };
}

/** The tallest the picture gets, metres: the winner's raised hands and marker above, and the carpet and name tags below. */
const PICTURE_HEIGHT = 6.6;

export interface PodiumCamera {
  /** Down the road from the podium, metres. */
  readonly distance: number;
  /** The camera's height above the road, and what it looks at (above the road at the podium). */
  readonly height: number;
  readonly lookAt: number;
  /** Vertical field of view, degrees. */
  readonly fov: number;
}

/**
 * The camera that has the podium inside `framing`: back far enough for its width, or its height.
 * `t` is seconds into the shot: a slow push in, because a still picture reads as a frozen one.
 */
export function podiumCamera(aspect: number, t = 0): PodiumCamera {
  const fov = 40;
  const frame = podiumFraming(aspect);
  const tan = Math.tan((fov * Math.PI) / 360);
  const half = Math.max(...podiumPlan().map((s) => Math.abs(s.x) + s.width / 2)) + 0.35;
  const forWidth = half / (tan * aspect * frame.width);
  const forHeight = PICTURE_HEIGHT / (2 * tan * frame.height);
  const distance = Math.max(forWidth, forHeight);
  const push = 0.07 * distance * Math.min(1, Math.max(0, t) / 8);
  return { distance: distance - push, height: 1.7, lookAt: 2.2, fov };
}

/** Easing for the camera and the framing: slow in, slow out. */
export const smooth = (x: number): number => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};

/**
 * How tall the span `a` to `b` stands on the screen, in CSS pixels, for a canvas `height` pixels
 * high. A measuring aid for the checks: what "bigger" is measured in. The camera's matrices must be current.
 */
export function screenSpan(
  camera: PerspectiveCamera,
  a: Vector3,
  b: Vector3,
  height: number,
): number {
  const top = a.clone().project(camera);
  const bottom = b.clone().project(camera);
  return (Math.abs(top.y - bottom.y) / 2) * height;
}

// ---------------------------------------------------------------------------------------------
// Standing the riders up

interface Stance {
  /** Height of the hips with the legs straight and the soles on the ground, in the rider's own units. */
  hipY: number;
  /** The shoe's height from sole to ankle. */
  ankleY: number;
}
const stances = new WeakMap<RiderActor, Stance>();

/**
 * Takes the bike away and stands the rider on the root's height, legs straight, back upright.
 * Returns what puts them back on the bike (the race poses the rest afresh every frame).
 */
export function standUp(actor: RiderActor): () => void {
  const { joints, rig } = actor;
  if (!joints || !rig) return () => undefined;
  const sole = new Box3();
  const shoe = new Box3();
  joints.ankles[0].traverse((node) => {
    const mesh = node as Mesh;
    if (!mesh.isMesh) return;
    mesh.geometry.computeBoundingBox();
    shoe.copy(mesh.geometry.boundingBox as Box3);
    sole.union(shoe);
  });
  const ankleY = Number.isFinite(sole.min.y) ? -sole.min.y : 0.08;
  const hipY = ankleY + rig.shin + rig.thigh;
  stances.set(actor, { hipY, ankleY });
  for (const part of joints.bikeParts) part.visible = false;
  const was = actor.lean.position.y;
  const marker = actor.lean.getObjectByName('marker');
  const markerWas = marker ? { visible: marker.visible, y: marker.position.y } : null;
  const wakeWas = actor.wake.visible;
  actor.wake.visible = false;
  return () => {
    for (const part of joints.bikeParts) part.visible = true;
    actor.lean.position.y = was;
    actor.wake.visible = wakeWas;
    if (marker && markerWas) {
      marker.visible = markerWas.visible;
      marker.position.y = markerWas.y;
    }
    stances.delete(actor);
  };
}

const norm = (v: Vec3): Vec3 => {
  const n = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / n, v[1] / n, v[2] / n];
};

/** Where the hand goes from the shoulder, as a direction in the rider's space (+x to the side `side`). */
function handDirection(mood: Mood, side: -1 | 1, waving: -1 | 1, t: number, phase: number): Vec3 {
  const w = t * 7.5 + phase;
  if (mood === 'cheer') {
    // Both arms up in a V, pumping a little.
    return norm([side * (0.7 + 0.12 * Math.sin(w)), 0.8 + 0.1 * Math.cos(w * 0.9), -0.05]);
  }
  if (mood === 'wave' && side === waving) {
    // The near arm up and swinging side to side.
    return norm([side * 0.4 + 0.3 * Math.sin(w * 1.3), 0.9, -0.12]);
  }
  // Hanging, with a small sway.
  return norm([side * (0.2 + 0.04 * Math.sin(t * 1.7 + phase)), -1, 0.04]);
}

/**
 * Poses a rider who has been stood up (`standUp`), `t` seconds into the ceremony; `phase` keeps
 * the riders from moving in step. A cheering rider hops a little; every rider breathes.
 */
export function poseOnPodium(
  actor: RiderActor,
  mood: Mood,
  t: number,
  phase: number,
  waving: -1 | 1 = 1,
): void {
  const { joints, rig } = actor;
  const stance = stances.get(actor);
  if (!joints || !rig || !stance) return;
  const { hipY, ankleY } = stance;
  const sides = [-1, 1] as const;
  const breath = Math.sin(t * 2.1 + phase);
  const hop = mood === 'cheer' ? Math.abs(Math.sin(t * 5 + phase)) * 0.09 : 0;
  actor.lean.position.y = hop;
  // The legs hang straight down from the hips.
  sides.forEach((side, i) => {
    const x = side * rig.hipX;
    const hip = joints.hips[i] as Object3D;
    hip.position.set(x, hipY, 0);
    hip.quaternion.identity();
    const knee = joints.knees[i] as Object3D;
    knee.position.set(x, hipY - rig.thigh, 0);
    knee.quaternion.identity();
    const ankle = joints.ankles[i] as Object3D;
    ankle.position.set(x, ankleY, 0);
    ankle.rotation.set(0, 0, 0);
  });
  // Upright, the shoulders swaying a touch.
  const torso = actor.torso;
  torso.position.set(0, hipY + (rig.torso.y - rig.hip[0]) + breath * 0.006, 0);
  torso.rotation.set(0.05, 0, Math.sin(t * 1.4 + phase) * 0.025);
  joints.head.rotation.set(0.035 - torso.rotation.x + Math.sin(t * 1.1 + phase) * 0.04, 0, 0);
  torso.updateMatrix();
  sides.forEach((side, i) => {
    const shoulderAt = new Vector3(
      side * SHOULDER.x * rig.chunkX,
      SHOULDER.y * rig.torsoLen,
      SHOULDER.z * rig.torsoLen,
    ).applyMatrix4(torso.matrix);
    const shoulder: Vec3 = [shoulderAt.x, shoulderAt.y, shoulderAt.z];
    const reach = (UPPER_ARM + FOREARM) * 0.97;
    const dir = handDirection(mood, side, waving, t, phase);
    const hand: Vec3 = [
      shoulder[0] + dir[0] * reach,
      shoulder[1] + dir[1] * reach,
      shoulder[2] + dir[2] * reach,
    ];
    const up = dir[1] > 0;
    const arm = solveArm(
      shoulder,
      hand,
      UPPER_ARM,
      FOREARM,
      up ? [side, 0.1, 0.5] : [side * 0.3, 0, 1],
    );
    const elbow = new Vector3(...arm.elbow);
    const upper = joints.upperArms[i] as Object3D;
    const fore = joints.foreArms[i] as Object3D;
    upper.position.copy(shoulderAt);
    upper.quaternion.copy(quatFromDown(elbow.clone().sub(shoulderAt)));
    fore.position.copy(elbow);
    fore.quaternion.copy(quatFromDown(new Vector3(...arm.hand).sub(elbow)));
  });
  // The player's marker rides above the head, bobbing.
  const marker = actor.lean.getObjectByName('marker');
  if (marker) {
    marker.visible = true;
    marker.position.y = hipY + 1.15 + Math.sin(t * 5 + phase) * 0.06;
  }
}

// ---------------------------------------------------------------------------------------------
// The podium itself

const CARPET = { width: 9.6, depth: 4.4 };
/** The sponsor wall stands just behind the carpet's back edge (the carpet's middle is 0.2 toward the camera), metres. */
export const WALL_Z = CARPET.depth / 2 - 0.2 + 0.1;
/** Box colors by place: gold, silver, bronze. */
const BOX_COLOR: Record<1 | 2 | 3, number> = { 1: 0xffc81e, 2: 0xf1f4fa, 3: 0xe29a5c };
const INK = 0x1d1b22;

/** A digit for a box's front, drawn once to a small canvas and sampled unfiltered. */
function numeral(place: number, font: string): Mesh {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `56px ${font}`;
    ctx.fillStyle = `#${INK.toString(16).padStart(6, '0')}`;
    ctx.fillText(String(place), 32, 36);
  }
  const texture = new CanvasTexture(canvas);
  texture.magFilter = NearestFilter;
  texture.colorSpace = SRGBColorSpace;
  return new Mesh(
    new PlaneGeometry(1, 1),
    new MeshBasicMaterial({ map: texture, transparent: true, alphaTest: 0.5, side: DoubleSide }),
  );
}

export interface PodiumSet {
  readonly group: Group;
  /** Where a rider's soles go, by place, in the group's space. */
  readonly stand: ReadonlyMap<number, Vector3>;
  /** The partner tiles of the wall (middle, height in metres), in the group's space: for the checks to measure. */
  readonly tiles?: readonly { readonly at: Vector3; readonly height: number }[];
  dispose(): void;
}

/**
 * The boxes, their numbers and the carpet, at the origin of their own space, and (when the event
 * has a roster) the sponsor wall behind them.
 */
export function buildPodiumSet(font: string, roster: Roster | null = null): PodiumSet {
  const group = new Group();
  const b = new MeshBuilder();
  b.box([0, 0.03, -0.2], [CARPET.width, 0.06, CARPET.depth], PALETTE.tentRed);
  const stand = new Map<number, Vector3>();
  const numbers: Mesh[] = [];
  // The set stands facing the camera, turned half way round: what the camera sees on its left is +x here.
  for (const plan of podiumPlan()) {
    const slot = { ...plan, x: -plan.x };
    b.box([slot.x, slot.top / 2, 0], [slot.width, slot.top, slot.depth], BOX_COLOR[plan.place]);
    // A dark lip round the top, so the edge reads against the sky and the rider's shoes.
    b.box([slot.x, slot.top - 0.04, 0], [slot.width + 0.1, 0.08, slot.depth + 0.1], INK);
    stand.set(plan.place, new Vector3(slot.x, slot.top, 0));
    const digit = numeral(plan.place, font);
    const size = Math.min(slot.top * 0.62, 0.9);
    digit.scale.set(size, size, 1);
    digit.position.set(slot.x, slot.top * 0.46, -slot.depth / 2 - 0.02);
    digit.rotation.y = Math.PI;
    numbers.push(digit);
  }
  const geometry = b.build();
  const material = new MeshLambertMaterial({
    vertexColors: true,
    flatShading: true,
    // The sun is behind the boxes' fronts, which left gold mustard and silver gray: a glow of their own.
    emissive: 0x403818,
  });
  group.add(new Mesh(geometry, material), ...numbers);
  // The set faces the camera turned half way round, and a plane faces +z: turn the wall too, so its lettering reads from the camera's side.
  const wall = roster ? buildWall(roster, font) : null;
  if (wall) {
    wall.mesh.position.set(0, WALL.height / 2, WALL_Z);
    wall.mesh.rotation.y = Math.PI;
    group.add(wall.mesh);
  }
  return {
    group,
    stand,
    dispose() {
      geometry.dispose();
      material.dispose();
      wall?.dispose();
      for (const digit of numbers) {
        digit.geometry.dispose();
        const m = digit.material as MeshBasicMaterial;
        m.map?.dispose();
        m.dispose();
      }
    },
  };
}
