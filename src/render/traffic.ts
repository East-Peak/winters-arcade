import {
  Camera,
  Frustum,
  Group,
  InstancedMesh,
  Matrix4,
  Color,
  Quaternion,
  Sphere,
  Vector3,
} from 'three';
import { ACTOR_SCALE } from './actors';
import { CENTRE, type HighwayPoint } from './bank';
import { DEFAULT_STYLE } from './look';
import { ROUND_SCALE, rigFor } from './riderRound';
import { fogHides } from './cull';
import { hash2 } from './noise';
import { SIZES, vehicleGeometry, type VehicleKind } from './vehicles';
import { trafficMaterial } from './trafficMaterial';

/*
 * Freeway traffic: the lofted, smooth-shaded vehicles of `vehicles.ts`, driving the highway both
 * ways at a steady speed, their place a function of the clock. Each shape is one instanced mesh
 * (its body tinted per car by the instance color, the glass, tires and lights not), a pickup with
 * hay in its bed a second: five draw calls for all of the traffic.
 */

/** Late-90s car colors: a red, a cream, a teal, a forest green, a mustard, a charcoal. */
export const BODY_COLORS = [0xc3342b, 0xe6dcc0, 0x2f8f9b, 0x2f6b3f, 0xd9a62b, 0x5b6068] as const;

// ----------------------------------------------------------------------------- the plan

export interface Car {
  readonly kind: VehicleKind;
  /** A pickup with hay in its bed. */
  readonly load: boolean;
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

/** The scale the riders and the moto are drawn at in the world: the vehicles stand at it too. */
export const VEHICLE_SCALE = ACTOR_SCALE * ROUND_SCALE * rigFor(DEFAULT_STYLE).grow;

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
        load: kind === 'pickup' && hash2(i, dir, 94) < 0.4,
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
const radiusOf = (kind: VehicleKind): number => SIZES[kind].length / 2 + 0.5;

/**
 * How far off a car is still drawn, metres. The fog is three quarters solid there (it runs from 90
 * to 560 m), and a car is a dozen pixels long: past it a car costs its two thousand triangles for a
 * smudge. From the last road, at the line, the whole interstate lies beyond it.
 */
export const TRAFFIC_SIGHT = 440;

/** Is a car at `pose` near enough to the eye to be drawn? */
export function inSight(
  eye: { readonly x: number; readonly y: number; readonly z: number },
  pose: { readonly x: number; readonly y: number; readonly z: number },
): boolean {
  return (
    (pose.x - eye.x) ** 2 + (pose.y - eye.y) ** 2 + (pose.z - eye.z) ** 2 <=
    TRAFFIC_SIGHT * TRAFFIC_SIGHT
  );
}

export function buildTraffic(points: readonly HighwayPoint[]): Traffic {
  const plan = planTraffic(points);
  const group = new Group();
  group.name = 'traffic';
  const material = trafficMaterial();
  const groups = new Map<string, Car[]>();
  for (const car of plan.cars) {
    const key = `${car.kind}${car.load ? '+' : ''}`;
    groups.set(key, [...(groups.get(key) ?? []), car]);
  }
  const parts: { cars: Car[]; colors: Color[]; radius: number; meshes: InstancedMesh[] }[] = [];
  for (const cars of groups.values()) {
    const { kind, load } = cars[0]!;
    const mesh = new InstancedMesh(vehicleGeometry(kind, load), material, cars.length);
    // The traffic culls its own cars, so the mesh's own bounding sphere (one car's) is not asked.
    mesh.frustumCulled = false;
    mesh.name = `traffic-${kind}${load ? '-loaded' : ''}`;
    group.add(mesh);
    const colors = cars.map((car) => new Color(car.color));
    colors.forEach((color, i) => mesh.setColorAt(i, color));
    parts.push({ cars, colors, radius: radiusOf(kind), meshes: [mesh] });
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
            if (!inSight(eye, pose)) return;
            center.center.set(pose.x, pose.y + 1.2 * VEHICLE_SCALE, pose.z);
            center.radius = (radius + 1.2) * pose.scale * VEHICLE_SCALE;
            if (fogHides(eye, forward, center.center, center.radius)) return;
            if (!frustum.intersectsSphere(center)) return;
          }
          quat.setFromAxisAngle(up, pose.yaw);
          matrix.compose(
            place.set(pose.x, pose.y, pose.z),
            quat,
            size.setScalar(pose.scale * VEHICLE_SCALE),
          );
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
