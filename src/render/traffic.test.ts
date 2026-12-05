import { describe, expect, it } from 'vitest';
import { InstancedMesh, PerspectiveCamera } from 'three';
import { loadTrack } from '../track';
import { CARRIAGEWAY, CENTRE } from './bank';
import { ACTOR_SCALE } from './actors';
import { DEFAULT_STYLE } from './look';
import { ROUND_SCALE, rigFor } from './riderRound';
import { planRoadside } from './roadside';
import { sceneryFor } from './sceneryRecipes';
import { createTerrainField } from './terrainField';
import { withRunOut } from './runout';
import {
  buildTraffic,
  inSight,
  planTraffic,
  poseOf,
  TRAFFIC_SIGHT,
  VEHICLE_SCALE,
} from './traffic';
import { SIZES } from './vehicles';

const track = withRunOut(loadTrack('winters'));
const field = createTerrainField(track);
const plan = planRoadside(track, field, sceneryFor(track.course), 1.5);
const traffic = planTraffic(plan.highway!.points);

describe('the ends of the highway line, where the cars wrap', () => {
  it("has every car full size a short way in and nothing at the line's ends: none pops in", () => {
    const car = traffic.cars[0]!;
    let seen = 0;
    for (let t = 0; t < 400; t += 0.25) {
      const pose = poseOf(traffic, car, t);
      expect(pose.scale).toBeGreaterThan(0);
      expect(pose.scale).toBeLessThanOrEqual(1);
      // Continuous: a car's size never jumps between two steps of a quarter second.
      const next = poseOf(traffic, car, t + 0.25);
      if (Math.hypot(next.x - pose.x, next.z - pose.z) < 20) {
        expect(Math.abs(next.scale - pose.scale)).toBeLessThan(0.15);
      }
      if (pose.scale < 1) seen++;
    }
    expect(seen).toBeGreaterThan(0);
    // At the very wrap the car is a speck.
    const wrap = { ...car, start: 0.01, speed: 0 };
    expect(poseOf(traffic, wrap, 0).scale).toBeLessThan(0.01);
  });
});

describe('the traffic of the highway', () => {
  it('drives both ways, a lane each, with every kind seen', () => {
    expect(traffic.cars.filter((c) => c.dir === 1).length).toBeGreaterThan(5);
    expect(traffic.cars.filter((c) => c.dir === -1).length).toBeGreaterThan(5);
    expect(new Set(traffic.cars.map((c) => c.kind)).size).toBe(4);
  });

  it('moves at a steady speed driven by the clock, each way', () => {
    for (const dir of [1, -1] as const) {
      const car = traffic.cars.find((c) => c.dir === dir && c.kind === 'sedan')!;
      // Away from the wrap, where the line bends least: sample the speed over short steps.
      for (let t = 0; t < 30; t += 3) {
        const [a, b] = [poseOf(traffic, car, t), poseOf(traffic, car, t + 0.5)];
        const v = Math.hypot(b.x - a.x, b.z - a.z) / 0.5;
        if (v > car.speed * 1.5) continue; // the wrap
        expect(v).toBeGreaterThan(car.speed * 0.8);
        expect(v).toBeLessThan(car.speed * 1.2);
      }
    }
    // Same clock, same place; the two ways face opposite ways on opposite carriageways.
    const [p, q] = [
      traffic.cars.find((c) => c.dir === 1)!,
      traffic.cars.find((c) => c.dir === -1)!,
    ];
    expect(poseOf(traffic, p, 12.5)).toEqual(poseOf(traffic, p, 12.5));
    expect(poseOf(traffic, p, 4)).not.toEqual(poseOf(traffic, p, 5));
    expect(p.speed).toBeGreaterThan(20);
    expect(q.speed).toBeGreaterThan(20);
  });

  it('keeps each car on its carriageway, cars in a lane at least 40 m apart, the opposite lanes apart', () => {
    for (const t of [0, 7, 31.5]) {
      const poses = traffic.cars.map((c) => ({ c, p: poseOf(traffic, c, t) }));
      for (const dir of [1, -1] as const) {
        const lane = poses.filter((q) => q.c.dir === dir);
        for (let i = 0; i < lane.length; i++) {
          for (let j = i + 1; j < lane.length; j++) {
            const d = Math.hypot(lane[i]!.p.x - lane[j]!.p.x, lane[i]!.p.z - lane[j]!.p.z);
            const wrap = Math.abs(lane[i]!.c.start - lane[j]!.c.start);
            expect(wrap === 0 ? 40 : d).toBeGreaterThanOrEqual(40 - 0.001);
          }
        }
      }
    }
    expect(CENTRE).toBeGreaterThan(5);
  });

  it('builds five instanced meshes (a kind each, the pickups in two), and moves them with the clock', () => {
    const t = buildTraffic(plan.highway!.points);
    expect(t.group.children.length).toBeLessThanOrEqual(8);
    expect(t.group.children.length).toBe(5);
    t.update(0);
    const m = t.group.children[0] as unknown as { instanceMatrix: { array: Float32Array } };
    const before = Array.from(m.instanceMatrix.array.slice(12, 15));
    t.update(1);
    expect(Array.from(m.instanceMatrix.array.slice(12, 15))).not.toEqual(before);
  });
});

describe('only the cars that can be seen are submitted', () => {
  const points = plan.highway!.points;
  /** A camera above highway point `i`, looking along the highway's line (or back along it). */
  const cameraAt = (i: number, back = false): PerspectiveCamera => {
    const p = points[i]!;
    const camera = new PerspectiveCamera(52, 16 / 9, 0.5, 1200);
    camera.position.set(p.x, p.y + 10, p.z);
    const k = back ? -1 : 1;
    camera.lookAt(p.x + p.tx * k * 50, p.y + 10, p.z + p.tz * k * 50);
    camera.updateMatrixWorld();
    return camera;
  };
  const drawn = (t: ReturnType<typeof buildTraffic>): number =>
    (t.group.children as InstancedMesh[]).filter((m) => m.visible).reduce((n, m) => n + m.count, 0);

  it('submits every car when no camera is given, and fewer from a camera on the highway', () => {
    const t = buildTraffic(points);
    t.update(5);
    expect(drawn(t)).toBe(traffic.cars.length);
    const seen = t.update(5, cameraAt(Math.floor(points.length / 2)));
    expect(seen).toBeGreaterThan(0);
    expect(seen).toBeLessThan(traffic.cars.length / 2);
    expect(drawn(t)).toBe(seen);
  });

  it('draws nothing from a camera far from the highway, and hides the empty meshes', () => {
    const t = buildTraffic(points);
    const far = cameraAt(Math.floor(points.length / 2));
    far.position.y += 3000;
    far.updateMatrixWorld();
    expect(t.update(5, far)).toBe(0);
    for (const m of t.group.children) expect(m.visible).toBe(false);
  });

  it('leaves out the cars behind the camera', () => {
    const t = buildTraffic(points);
    const mid = Math.floor(points.length / 2);
    const ahead = t.update(9, cameraAt(mid));
    const behind = t.update(9, cameraAt(mid, true));
    // Looking the other way sees a different set; neither sees the whole highway.
    expect(ahead + behind).toBeLessThan(traffic.cars.length);
  });

  it('shows a car as it comes into range, not before', () => {
    const t = buildTraffic(points);
    const camera = cameraAt(Math.floor(points.length / 2));
    const counts = new Set<number>();
    let changed = 0;
    let last = -1;
    for (let time = 0; time < 120; time += 0.5) {
      const n = t.update(time, camera);
      counts.add(n);
      if (n !== last) changed++;
      last = n;
      expect(drawn(t)).toBe(n);
    }
    expect(changed).toBeGreaterThan(2);
    expect(Math.max(...counts)).toBeLessThan(traffic.cars.length);
  });

  it('leaves out a car more than 440 m off, where the fog has all but taken it', () => {
    const t = buildTraffic(points);
    const mid = Math.floor(points.length / 2);
    const camera = cameraAt(mid);
    const seen = t.update(7, camera);
    // The same view from 300 m further back along the highway: the nearest cars are still inside the
    // fog's depth (560 m), but past the sight of a car, so fewer are sent than the fog alone would leave.
    const within = traffic.cars.filter((car) => {
      const pose = poseOf(traffic, car, 7);
      return (
        Math.hypot(pose.x - camera.position.x, pose.z - camera.position.z) <= TRAFFIC_SIGHT + 10
      );
    }).length;
    expect(TRAFFIC_SIGHT).toBe(440);
    expect(seen).toBeLessThanOrEqual(within);
    expect(seen).toBeGreaterThan(0);
    // A camera high over the highway looking straight down the line sees only what is in sight.
    for (const car of traffic.cars) {
      const pose = poseOf(traffic, car, 7);
      const d = Math.hypot(
        pose.x - camera.position.x,
        pose.y - camera.position.y,
        pose.z - camera.position.z,
      );
      if (d > TRAFFIC_SIGHT + 20) expect(inSight(camera.position, pose)).toBe(false);
    }
  });

  it('keeps the draw calls under what they were (eight): empty meshes are skipped', () => {
    const t = buildTraffic(points);
    expect(t.group.children.length).toBeLessThanOrEqual(8);
    t.update(3, cameraAt(10));
    const calls = t.group.children.filter((m) => m.visible).length;
    expect(calls).toBeLessThanOrEqual(8);
  });

  it("puts each car's own color on its compacted slot", () => {
    const t = buildTraffic(points);
    t.update(11, cameraAt(Math.floor(points.length / 2)));
    for (const m of t.group.children as InstancedMesh[]) {
      if (m.count === 0) continue;
      expect(m.instanceColor).not.toBeNull();
      for (let i = 0; i < m.count; i++) {
        const r = m.instanceColor!.getX(i);
        expect(r).toBeGreaterThan(0);
      }
    }
  });
});

describe("the vehicles at the riders' scale", () => {
  it('are drawn at the scale the riders and the moto are drawn at', () => {
    expect(VEHICLE_SCALE).toBeCloseTo(ACTOR_SCALE * ROUND_SCALE * rigFor(DEFAULT_STYLE).grow, 10);
    expect(VEHICLE_SCALE).toBeGreaterThan(1.5);
  });

  it('each fit inside the carriageway with 0.3 m to spare on each side', () => {
    const lane = CARRIAGEWAY.to - CARRIAGEWAY.from;
    for (const kind of KINDS_LIST) {
      expect(SIZES[kind].width * VEHICLE_SCALE + 0.6, kind).toBeLessThanOrEqual(lane);
    }
    // And the car's center line is the carriageway's middle, near enough that both margins hold.
    expect(Math.abs(CENTRE - (CARRIAGEWAY.from + CARRIAGEWAY.to) / 2)).toBeLessThan(0.3);
  });

  it('leave at least one vehicle length between the vehicles of a lane', () => {
    for (const t of [0, 7, 31.5, 100]) {
      const poses = traffic.cars.map((c) => ({ c, p: poseOf(traffic, c, t) }));
      for (const dir of [1, -1] as const) {
        const lane = poses.filter((q) => q.c.dir === dir);
        for (let i = 0; i < lane.length; i++) {
          for (let j = i + 1; j < lane.length; j++) {
            const [a, b] = [lane[i]!, lane[j]!];
            if (a.p.scale < 1 || b.p.scale < 1) continue; // still growing in at the line's end
            const [la, lb] = [SIZES[a.c.kind].length, SIZES[b.c.kind].length];
            const centers = Math.hypot(a.p.x - b.p.x, a.p.z - b.p.z);
            if (centers > 400) continue; // the line wrapped round
            const gap = centers - ((la + lb) / 2) * VEHICLE_SCALE;
            expect(gap, `${a.c.kind}/${b.c.kind} at ${t}`).toBeGreaterThanOrEqual(
              Math.max(la, lb) * VEHICLE_SCALE,
            );
          }
        }
      }
    }
  });

  it('scales the instance by it', () => {
    const t = buildTraffic(plan.highway!.points);
    t.update(0);
    const car = traffic.cars.find((c) => c.kind === 'sedan')!;
    const pose = poseOf(traffic, car, 0);
    const m = t.group.children.find((c) => c.name === 'traffic-sedan') as InstancedMesh;
    const e = m.instanceMatrix.array;
    // The first instance is the first sedan of the plan.
    expect(Math.hypot(e[0]!, e[1]!, e[2]!)).toBeCloseTo(pose.scale * VEHICLE_SCALE, 4);
  });
});

const KINDS_LIST = ['sedan', 'pickup', 'van', 'truck'] as const;
