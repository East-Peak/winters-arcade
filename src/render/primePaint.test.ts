import { PerspectiveCamera, Vector3, Color, type Mesh } from 'three';
import { describe, expect, it } from 'vitest';
import { loadTrack, pieces, toWorld } from '../track';
import { LANE } from './padPaint';
import {
  cameraPose,
  LANDSCAPE_RIG,
  PHONE_LANDSCAPE_RIG,
  PORTRAIT_RIG,
  type CameraRig,
} from './camera';
import { PALETTE } from './palette';
import { primeLine, PRIME_LINE } from './primePaint';
import { buildRoad } from './roadMesh';

const track = loadTrack('winters');
const primes = pieces(track.course, 'prime');
const RACE_SPEED = 30;

describe('the line of a prime', () => {
  it('runs across the whole road, centered on the line the rule reads', () => {
    const [a, b, c, d] = primeLine({ at: 1200 });
    const ss = [a, b, c, d].map((p) => p.s);
    const ds = [a, b, c, d].map((p) => p.d);
    expect(Math.min(...ds)).toBe(-PRIME_LINE.halfRoad);
    expect(Math.max(...ds)).toBe(PRIME_LINE.halfRoad);
    // The rule's line is its middle: a rider is first "across" at the paint's centre.
    expect((Math.min(...ss) + Math.max(...ss)) / 2).toBeCloseTo(1200, 12);
    expect(Math.max(...ss) - Math.min(...ss)).toBeCloseTo(PRIME_LINE.depth, 12);
  });
});

describe('the prime line as paint on the road', () => {
  const paint = new Color(PALETTE.primePaint);

  function lineTriangles(): Vector3[][] {
    const out: Vector3[][] = [];
    for (const child of buildRoad(track, []).children.filter((c) => c.name.startsWith('paint-'))) {
      const geometry = (child as Mesh).geometry;
      const position = geometry.getAttribute('position');
      const color = geometry.getAttribute('color');
      const index = geometry.getIndex();
      const count = index ? index.count : position.count;
      for (let t = 0; t < count; t += 3) {
        const ids = [0, 1, 2].map((k) => (index ? index.getX(t + k) : t + k));
        const i0 = ids[0] as number;
        if (
          Math.abs(color.getX(i0) - paint.r) < 1e-3 &&
          Math.abs(color.getY(i0) - paint.g) < 1e-3 &&
          Math.abs(color.getZ(i0) - paint.b) < 1e-3
        )
          out.push(
            ids.map((i) => new Vector3(position.getX(i), position.getY(i), position.getZ(i))),
          );
      }
    }
    return out;
  }

  it('is painted flat, face up, one quad (two triangles) a prime, and only where a prime is', () => {
    const triangles = lineTriangles();
    expect(triangles).toHaveLength(primes.length * 2);
    for (const [a, b, c] of triangles as [Vector3, Vector3, Vector3][]) {
      const normal = b.clone().sub(a).cross(c.clone().sub(a));
      expect(normal.y, 'faces down: it would be culled').toBeGreaterThan(0);
    }
    const slice = loadTrack('slice');
    const none = buildRoad(slice, []).children.every((child) => {
      const color = (child as Mesh).geometry.getAttribute('color');
      for (let i = 0; i < color.count; i++)
        if (
          Math.abs(color.getX(i) - paint.r) < 1e-3 &&
          Math.abs(color.getY(i) - paint.g) < 1e-3 &&
          Math.abs(color.getZ(i) - paint.b) < 1e-3
        )
          return false;
      return true;
    });
    expect(none).toBe(true);
  });

  /** How the first prime's line looks from `distance` metres short of it, through a rig, in pixels. */
  function seen(rig: CameraRig, width: number, height: number, distance: number, which = 0) {
    const at = primes[which]!.at;
    const pose = cameraPose(track, at - distance, 1.8, rig);
    const camera = new PerspectiveCamera(pose.fov, width / height, 0.1, 600);
    camera.position.set(pose.position.x, pose.position.y, pose.position.z);
    camera.lookAt(pose.target.x, pose.target.y, pose.target.z);
    camera.updateMatrixWorld();
    const project = (s: number, d: number) => {
      const w = toWorld(track, s, d);
      const v = new Vector3(w.x, w.y, w.z).project(camera);
      return {
        x: ((v.x + 1) / 2) * width,
        y: ((1 - v.y) / 2) * height,
        inView: Math.abs(v.x) <= 1 && v.z < 1,
      };
    };
    // The lane the riders ride: the line must be seen across at least that much.
    const ends = [LANE.from, LANE.to].map((d) => project(at, d));
    const [near, far] = [at - PRIME_LINE.depth / 2, at + PRIME_LINE.depth / 2].map((s) =>
      project(s, 1.7),
    );
    return {
      inView: ends.every((p) => p.inView),
      wide: Math.abs(ends[1]!.x - ends[0]!.x),
      tall: near!.y - far!.y,
    };
  }

  it('reads on a laptop screen from 3 s out and on a phone from 2 s out, for every prime', () => {
    // The first prime stands on a bend, where the phone's narrow view clips it a second sooner.
    primes.forEach((_, which) => {
      const laptop = seen(LANDSCAPE_RIG, 1280, 720, RACE_SPEED * 3, which);
      expect(laptop.inView).toBe(true);
      expect(laptop.wide).toBeGreaterThanOrEqual(20);
      // Squashed by the view down the road, a band 4 m deep is still a few pixels of colour.
      expect(laptop.tall).toBeGreaterThanOrEqual(2.5);
      const phone = seen(PORTRAIT_RIG, 390, 844, RACE_SPEED * 2, which);
      expect(phone.inView).toBe(true);
      expect(phone.wide).toBeGreaterThanOrEqual(20);
      expect(phone.tall).toBeGreaterThanOrEqual(6);
      // A phone on its side is a short screen with a rig of its own, tipped further down: the line
      // is in view from as far out, drawn no smaller than the landscape rig drew it on that phone.
      const sideways = seen(PHONE_LANDSCAPE_RIG, 844, 390, RACE_SPEED * 3, which);
      const before = seen(LANDSCAPE_RIG, 844, 390, RACE_SPEED * 3, which);
      expect(sideways.inView).toBe(true);
      expect(sideways.wide).toBeGreaterThanOrEqual(before.wide);
      expect(sideways.tall).toBeGreaterThanOrEqual(before.tall);
    });
  });
});
