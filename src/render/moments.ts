import {
  BufferGeometry,
  Group,
  IcosahedronGeometry,
  Mesh,
  MeshBasicMaterial,
  type PerspectiveCamera,
} from 'three';
import type { Track } from '../track/types';
import { toWorld } from '../track/query';
import { DEFAULT_STYLE } from './look';
import type { Line } from './lines';
import { dogLump, windmillWheelLump, WINDMILL_HUB, type DogPose } from './props/momentKit';
import { beaconLit, dogAt } from './reaction';
import { PERSON_SCALE } from './personBody';
import { material } from './riderRound';
import type { TerrainField } from './terrainField';

/*
 * The two things that really move along the road, each its own small mesh (the washing, the bunting and the
 * crowds move on the GPU instead): a windmill's wheel, turning, and a dog that runs along a fence and sits.
 * One draw call each, and only while they are near the player.
 */

export interface DogRun {
  readonly side: 1 | -1;
  /** The fence's distance from the centerline (the dog runs behind it: see `dogLateral`). */
  readonly lateral: number;
  readonly from: number;
  readonly to: number;
}

/** The run is this long, metres, along the fence. */
const RUN = 62;
/** The first rail fence of at least 90 m that starts past the first 300 m of the lap. */
export function pickDogRun(lines: readonly Line[]): DogRun | null {
  for (const line of lines) {
    if (line.kind !== 'rail') continue;
    const first = line.points[0];
    const last = line.points[line.points.length - 1];
    if (!first || !last || first.s < 300 || last.s - first.s < 90) continue;
    const from = Math.round(first.s + 12);
    return { side: line.side, lateral: line.lateral, from, to: from + RUN };
  }
  return null;
}

/** How far from the centerline the dog runs: behind the fence, in its own field, not on the road's verge. */
export const dogLateral = (run: DogRun): number => run.lateral + 1.2;

interface Path {
  readonly step: number;
  readonly x: Float32Array;
  readonly y: Float32Array;
  readonly z: Float32Array;
}

const STEP = 1.5;

function pathOf(track: Track, field: TerrainField, run: DogRun): Path {
  const n = Math.ceil((run.to - run.from) / STEP) + 1;
  const [x, y, z] = [new Float32Array(n), new Float32Array(n), new Float32Array(n)];
  for (let i = 0; i < n; i++) {
    const p = toWorld(track, run.from + i * STEP, run.side * dogLateral(run));
    x[i] = p.x;
    z[i] = p.z;
    y[i] = field.heightAt(p.x, p.z);
  }
  return { step: STEP, x, y, z };
}

/** A windmill to turn: where the hub is and which way the wheel faces. */
export interface WheelSite {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
}

/** A mast's beacon: where the light is. */
export interface BeaconSite {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** The beacon shows from this far, metres: a red point on the skyline well past the fog. */
const BEACON_SHOWN = 1500;

export interface Moments {
  readonly group: Group;
  /** Called each frame from the frame clock: the player's lap distance and the camera. */
  update(time: number, playerS: number, camera: PerspectiveCamera): void;
}

const SHOWN_WITHIN = 260;
const WHEEL_NEAR = 120;

export function buildMoments(
  track: Track,
  field: TerrainField,
  wheels: readonly WheelSite[],
  dog: DogRun | null,
  beacons: readonly BeaconSite[] = [],
): Moments | null {
  if (wheels.length === 0 && !dog && beacons.length === 0) return null;
  const group = new Group();
  group.name = 'moments';
  const toon = material(DEFAULT_STYLE);
  // The prototypes are built the first time they are wanted (not in the first frame's scene build).
  let wheelNear: BufferGeometry | null = null;
  let wheelFar: BufferGeometry | null = null;
  const wheelMeshes = wheels.map((w) => {
    const m = new Mesh(new BufferGeometry(), toon);
    m.visible = false;
    m.rotation.order = 'YXZ';
    m.rotation.y = w.yaw;
    const [, hy, hz] = WINDMILL_HUB;
    m.position.set(w.x + hz * Math.sin(w.yaw), w.y + hy, w.z + hz * Math.cos(w.yaw));
    m.name = 'windmill-wheel';
    group.add(m);
    return m;
  });
  // The beacons: one small red ball each, lit in turn, scaled up with distance so it stays a few pixels across, and
  // past the fog (it is a light, not a surface).
  const lamp = new MeshBasicMaterial({ color: 0xff2a1a, fog: false });
  const lampGeometry = new IcosahedronGeometry(0.45, 0);
  const beaconMeshes = beacons.map((site) => {
    const m = new Mesh(lampGeometry, lamp);
    m.position.set(site.x, site.y, site.z);
    m.visible = false;
    m.name = 'mast-beacon';
    group.add(m);
    return m;
  });
  let poses: Record<DogPose, BufferGeometry> | null = null;
  const path = dog ? pathOf(track, field, dog) : null;
  const dogMesh = dog ? new Mesh(new BufferGeometry(), toon) : null;
  if (dogMesh) {
    dogMesh.scale.setScalar(PERSON_SCALE * 1.25);
    dogMesh.visible = false;
    dogMesh.name = 'dog';
    dogMesh.rotation.order = 'YXZ';
    group.add(dogMesh);
  }
  const lap = track.length;
  return {
    group,
    update(time, playerS, camera) {
      const lit = beaconLit(time);
      beacons.forEach((site, i) => {
        const d = Math.hypot(camera.position.x - site.x, camera.position.z - site.z);
        const mesh = beaconMeshes[i]!;
        mesh.visible = lit && d < BEACON_SHOWN;
        mesh.scale.setScalar(Math.max(1, d / 110));
      });
      for (let i = 0; i < wheels.length; i++) {
        const w = wheels[i]!;
        const mesh = wheelMeshes[i]!;
        const d = Math.hypot(camera.position.x - w.x, camera.position.z - w.z);
        mesh.visible = d < 400;
        if (!mesh.visible) continue;
        wheelNear ??= windmillWheelLump(true).build();
        wheelFar ??= windmillWheelLump(false).build();
        mesh.geometry = d < WHEEL_NEAR ? wheelNear : wheelFar;
        mesh.rotation.z = -time * 1.6;
      }
      if (!dog || !dogMesh || !path) return;
      const s = ((playerS % lap) + lap) % lap;
      dogMesh.visible = Math.abs(s - dog.from) < SHOWN_WITHIN;
      if (!dogMesh.visible) return;
      poses ??= {
        trotA: dogLump('trotA').build(),
        trotB: dogLump('trotB').build(),
        sit: dogLump('sit').build(),
      };
      const state = dogAt(s, dog);
      const f = Math.min(path.x.length - 1.001, Math.max(0, (state.s - dog.from) / path.step));
      const i = Math.floor(f);
      const t = f - i;
      const [x, y, z] = [
        path.x[i]! + (path.x[i + 1]! - path.x[i]!) * t,
        path.y[i]! + (path.y[i + 1]! - path.y[i]!) * t,
        path.z[i]! + (path.z[i + 1]! - path.z[i]!) * t,
      ];
      dogMesh.position.set(x, y, z);
      // Facing along the fence, the way the dog runs (a sitting dog watches the road).
      const dx = path.x[i + 1]! - path.x[i]!;
      const dz = path.z[i + 1]! - path.z[i]!;
      dogMesh.rotation.y =
        state.mode === 'sit' ? Math.atan2(dx, dz) + dog.side * 0.9 : Math.atan2(dx, dz);
      dogMesh.geometry =
        state.mode === 'sit'
          ? poses.sit
          : Math.floor(time * 9) % 2 === 0
            ? poses.trotA
            : poses.trotB;
      // The trot bobs a little.
      if (state.mode === 'run') dogMesh.position.y += Math.abs(Math.sin(time * 9 * Math.PI)) * 0.04;
    },
  };
}
