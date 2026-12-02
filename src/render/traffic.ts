import {
  Camera,
  Frustum,
  Group,
  InstancedMesh,
  Matrix4,
  MeshLambertMaterial,
  Color,
  Quaternion,
  Sphere,
  Vector3,
} from 'three';
import { CENTRE, type HighwayPoint } from './bank';
import { fogHides } from './cull';
import { hash2 } from './noise';
import { PropBuilder, wheel } from './props/propKit';

/*
 * Freeway traffic: arcade-shaped vehicles (a body, a separate cabin with dark glass, wheels,
 * lights) that drive the highway both ways at a steady speed, their place a function of the clock.
 * Each of the four shapes is two instanced meshes (the body, tinted per car; the rest, untinted),
 * so all of the traffic costs eight draw calls.
 */

export type VehicleKind = 'sedan' | 'pickup' | 'van' | 'truck';
export const KINDS: readonly VehicleKind[] = ['sedan', 'pickup', 'van', 'truck'];

const GLASS = 0x252c33;
const TIRE = 0x1d1d20;
const HUB = 0x8d9298;
const HEAD = 0xf4efd0;
const TAIL = 0xc23a30;
const CARGO = 0xe4e0d2;
const CHASSIS = 0x3a3b3f;
const WHITE = 0xffffff;

/** Muted body colors. */
export const BODY_COLORS = [0xd8d4c4, 0x9a3b34, 0x4a6f93, 0x44484c, 0xb4ad98, 0x5f7a5e] as const;

export interface VehicleShape {
  /** The part that takes the car's color (the cabin's roof included). */
  readonly body: PropBuilder;
  /** Glass, wheels, lights, trim: the same on every car. */
  readonly detail: PropBuilder;
  readonly wheels: number;
  /** Length along x, metres. */
  readonly length: number;
}

/** A vehicle of one kind, facing +x with its wheels on y = 0. */
export function vehicleShape(kind: VehicleKind): VehicleShape {
  const body = new PropBuilder();
  const detail = new PropBuilder();
  let wheels = 0;
  const wheelAt = (x: number, z: number, r: number): void => {
    wheels++;
    detail.at([x, r, z], Math.PI / 2, () => wheel(detail, [0, 0, 0], r, 0.28, 8, TIRE, HUB, 0));
  };
  const lamps = (front: number, back: number, half: number, y: number): void => {
    for (const z of [-half, half]) {
      detail.box([front, y, z], [0.08, 0.18, 0.38], HEAD);
      detail.box([back, y, z], [0.08, 0.18, 0.38], TAIL);
    }
  };
  switch (kind) {
    case 'sedan':
      body.box([0, 0.68, 0], [4.5, 0.7, 1.8], WHITE);
      detail.box([-0.2, 1.3, 0], [2.3, 0.56, 1.64], GLASS, 0, 0.82);
      body.box([-0.2, 1.62, 0], [1.9, 0.1, 1.5], WHITE);
      for (const x of [-1.4, 1.4]) for (const z of [-0.85, 0.85]) wheelAt(x, z, 0.34);
      lamps(2.26, -2.26, 0.6, 0.78);
      return { body, detail, wheels, length: 4.5 };
    case 'pickup':
      body.box([0, 0.72, 0], [4.9, 0.8, 1.9], WHITE);
      detail.box([0.9, 1.35, 0], [1.9, 0.62, 1.7], GLASS, 0, 0.84);
      body.box([0.9, 1.7, 0], [1.6, 0.1, 1.55], WHITE);
      detail.box([-1.3, 1.16, 0], [2.3, 0.08, 1.7], CHASSIS);
      for (const z of [-0.88, 0.88]) body.box([-1.3, 1.34, z], [2.3, 0.38, 0.1], WHITE);
      body.box([-2.4, 1.34, 0], [0.1, 0.38, 1.7], WHITE);
      for (const x of [-1.55, 1.55]) for (const z of [-0.95, 0.95]) wheelAt(x, z, 0.4);
      lamps(2.46, -2.46, 0.65, 0.82);
      return { body, detail, wheels, length: 4.9 };
    case 'van':
      body.box([0, 0.85, 0], [4.8, 0.95, 1.95], WHITE);
      detail.box([-0.2, 1.52, 0], [3.9, 0.6, 1.98], GLASS, 0, 0.9);
      body.box([-0.2, 1.86, 0], [3.7, 0.12, 1.8], WHITE);
      for (const x of [-1.5, 1.5]) for (const z of [-0.9, 0.9]) wheelAt(x, z, 0.38);
      lamps(2.41, -2.41, 0.65, 0.9);
      return { body, detail, wheels, length: 4.8 };
    case 'truck':
      detail.box([-0.6, 0.62, 0], [8.4, 0.28, 1.9], CHASSIS);
      body.box([3.1, 1.45, 0], [1.9, 1.7, 2.3], WHITE);
      detail.box([3.78, 1.85, 0], [0.08, 0.7, 2.0], GLASS);
      detail.box([3.1, 1.9, 0], [0.9, 0.6, 2.34], GLASS);
      detail.box([-1.1, 2.05, 0], [6.2, 2.7, 2.4], CARGO);
      for (const x of [3.1, -1.6, -2.9]) for (const z of [-1.0, 1.0]) wheelAt(x, z, 0.5);
      lamps(4.06, -4.2, 0.8, 0.95);
      return { body, detail, wheels, length: 8.4 };
  }
}

// ----------------------------------------------------------------------------- the plan

export interface Car {
  readonly kind: VehicleKind;
  readonly color: number;
  /** +1 drives the highway's way along, on its right; -1 against it, on the other carriageway. */
  readonly dir: 1 | -1;
  /** Metres per second along the highway, the same for every car in its lane. */
  readonly speed: number;
  /** Where along the highway's line it is at time 0, metres. */
  readonly start: number;
}

export interface CarPose {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  /** 0 at the highway line's two ends, 1 a few car lengths in: cars grow out of the road where they come in. */
  readonly scale: number;
}

/** Metres over which a car grows to full size from either end of the line. */
export const GROW = 70;

/** Cars a lane keeps apart, metres, and how far each strays from an even spacing. */
const SPACING = 90;
const WANDER = 18;
/** Lane speeds, metres per second: about 62 and 56 miles an hour. */
const SPEED = { 1: 28, [-1]: 25 } as const;

export interface TrafficPlan {
  readonly cars: readonly Car[];
  /** The highway's cumulative length at each point. */
  readonly along: readonly number[];
  readonly length: number;
  readonly points: readonly HighwayPoint[];
}

export function planTraffic(points: readonly HighwayPoint[]): TrafficPlan {
  const along = [0];
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1] as HighwayPoint, points[i] as HighwayPoint];
    along.push((along[i - 1] as number) + Math.hypot(b.x - a.x, b.z - a.z));
  }
  const length = along.at(-1) ?? 0;
  const cars: Car[] = [];
  for (const dir of [1, -1] as const) {
    const n = Math.floor(length / SPACING);
    for (let i = 0; i < n; i++) {
      const roll = hash2(i, dir, 91);
      const kind: VehicleKind =
        roll < 0.42 ? 'sedan' : roll < 0.62 ? 'pickup' : roll < 0.88 ? 'van' : 'truck';
      cars.push({
        kind,
        color: BODY_COLORS[Math.floor(hash2(i, dir, 92) * BODY_COLORS.length)] as number,
        dir,
        speed: SPEED[dir],
        start: i * (length / n) + (hash2(i, dir, 93) - 0.5) * 2 * WANDER,
      });
    }
  }
  return { cars, along, length, points };
}

/** Where a car is at `time` seconds: its lane's speed and direction carry it round the highway's whole length. */
export function poseOf(plan: TrafficPlan, car: Car, time: number): CarPose {
  const { along, length, points } = plan;
  const u = (((car.start + car.dir * car.speed * time) % length) + length) % length;
  let k = 1;
  while (k < along.length - 1 && (along[k] as number) < u) k++;
  const [a, b] = [points[k - 1] as HighwayPoint, points[k] as HighwayPoint];
  const span = (along[k] as number) - (along[k - 1] as number) || 1;
  const t = (u - (along[k - 1] as number)) / span;
  const [px, pz] = [a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t];
  let [tx, tz] = [a.tx + (b.tx - a.tx) * t, a.tz + (b.tz - a.tz) * t];
  const l = Math.hypot(tx, tz) || 1;
  [tx, tz] = [tx / l, tz / l];
  // A car keeps to its own right: the near carriageway is on the highway's +right, the far one on its left.
  const lane = car.dir * CENTRE;
  return {
    x: px - tz * lane,
    y: a.y + (b.y - a.y) * t,
    z: pz + tx * lane,
    yaw: Math.atan2(-tz * car.dir, tx * car.dir),
    scale: Math.max(0.001, Math.min(1, Math.min(u, length - u) / GROW)),
  };
}

// ----------------------------------------------------------------------------- the meshes

export interface Traffic {
  readonly group: Group;
  /**
   * Moves the cars to where they are at `time` seconds. With a camera, only the cars it can see
   * (inside its view and short of the fog) are placed: they are packed to the front of each
   * instanced mesh, whose `count` is how many, and a mesh with none is hidden. Returns how many
   * cars were submitted. Without a camera every car is placed.
   */
  update(time: number, camera?: Camera): number;
}

/** A car's bounding sphere, metres from its center: half its length and a margin. */
const radiusOf = (kind: VehicleKind): number => vehicleShape(kind).length / 2 + 0.5;

export function buildTraffic(points: readonly HighwayPoint[]): Traffic {
  const plan = planTraffic(points);
  const group = new Group();
  group.name = 'traffic';
  const material = new MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const byKind = new Map<VehicleKind, Car[]>();
  for (const car of plan.cars) byKind.set(car.kind, [...(byKind.get(car.kind) ?? []), car]);
  const parts: { cars: Car[]; colors: Color[]; radius: number; meshes: InstancedMesh[] }[] = [];
  for (const kind of KINDS) {
    const cars = byKind.get(kind) ?? [];
    if (cars.length === 0) continue;
    const shape = vehicleShape(kind);
    const meshes = [shape.body, shape.detail].map((part, i) => {
      const mesh = new InstancedMesh(part.build(), material, cars.length);
      // The traffic culls its own cars, so the mesh's own bounding sphere (one car's) is not asked.
      mesh.frustumCulled = false;
      mesh.name = `traffic-${kind}-${i === 0 ? 'body' : 'detail'}`;
      group.add(mesh);
      return mesh;
    });
    const colors = cars.map((car) => new Color(car.color));
    colors.forEach((color, i) => meshes[0]!.setColorAt(i, color));
    parts.push({ cars, colors, radius: radiusOf(kind), meshes });
  }
  const matrix = new Matrix4();
  const quat = new Quaternion();
  const up = new Vector3(0, 1, 0);
  const place = new Vector3();
  const size = new Vector3(1, 1, 1);
  const frustum = new Frustum();
  const view = new Matrix4();
  const eye = new Vector3();
  const forward = new Vector3();
  const center = new Sphere();
  return {
    group,
    update(time, camera) {
      if (camera) {
        frustum.setFromProjectionMatrix(
          view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
        );
        camera.getWorldPosition(eye);
        camera.getWorldDirection(forward);
      }
      let submitted = 0;
      for (const { cars, colors, radius, meshes } of parts) {
        let n = 0;
        cars.forEach((car, i) => {
          const pose = poseOf(plan, car, time);
          if (camera) {
            center.center.set(pose.x, pose.y + 1.2, pose.z);
            center.radius = radius * pose.scale + 1.2;
            if (fogHides(eye, forward, center.center, center.radius)) return;
            if (!frustum.intersectsSphere(center)) return;
          }
          quat.setFromAxisAngle(up, pose.yaw);
          matrix.compose(place.set(pose.x, pose.y, pose.z), quat, size.setScalar(pose.scale));
          for (const mesh of meshes) mesh.setMatrixAt(n, matrix);
          meshes[0]!.setColorAt(n, colors[i]!);
          n++;
        });
        for (const mesh of meshes) {
          mesh.count = n;
          mesh.visible = n > 0;
          mesh.instanceMatrix.needsUpdate = true;
        }
        if (meshes[0]!.instanceColor) meshes[0]!.instanceColor.needsUpdate = true;
        submitted += n;
      }
      return submitted;
    },
  };
}
