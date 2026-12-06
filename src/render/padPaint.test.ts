import { PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadTrack, pieces, toWorld } from '../track';
import {
  cameraPose,
  LANDSCAPE_RIG,
  PHONE_LANDSCAPE_RIG,
  PORTRAIT_RIG,
  type CameraRig,
} from './camera';
import { ARM_TRAIL, LANE, padArms, PITCH, STRIPE } from './padPaint';
import { PALETTE } from './palette';
import { buildRoad } from './roadMesh';
import { Color, type Mesh } from 'three';

const track = loadTrack('winters');
const pads = pieces(track.course, 'pad');

/** Race speed, m/s: faster than any lap's average (about 25), so "3 s out" is the far side. */
const RACE_SPEED = 30;

describe('the chevrons of a pad', () => {
  const pad = { from: 450, to: 550 };

  it('stay inside the pad and inside the lane the riders ride, right of the yellow line', () => {
    const arms = padArms(pad);
    expect(arms.length).toBeGreaterThan(20);
    for (const arm of arms)
      for (const p of arm) {
        expect(p.s).toBeGreaterThanOrEqual(pad.from);
        expect(p.s).toBeLessThanOrEqual(pad.to);
        expect(p.d).toBeGreaterThanOrEqual(LANE.from);
        expect(p.d).toBeLessThanOrEqual(LANE.to);
      }
  });

  it('point down the road: the apex is ahead of the arms, one chevron every PITCH metres', () => {
    const arms = padArms(pad);
    const mid = (LANE.from + LANE.to) / 2;
    for (const arm of arms) {
      expect(arm[0].d).toBe(mid);
      const tail = Math.min(...arm.map((p) => p.s));
      expect(arm[0].s - tail).toBeCloseTo(ARM_TRAIL + STRIPE, 12);
    }
    const apexes = arms.filter((_, i) => i % 2 === 0).map((a) => a[0].s);
    apexes.slice(1).forEach((s, i) => expect(s - (apexes[i] as number)).toBeCloseTo(PITCH, 12));
  });

  it('grow with the pad: a longer pad draws more, nothing else changes', () => {
    expect(padArms({ from: 0, to: 200 }).length).toBeGreaterThan(
      padArms({ from: 0, to: 100 }).length,
    );
  });
});

describe('the pad as paint on the road', () => {
  const paintColor = new Color(PALETTE.padPaint);

  /** The painted triangles of the pad colour: world corners, per triangle. */
  function padTriangles(): Vector3[][] {
    const out: Vector3[][] = [];
    for (const child of buildRoad(track, []).children.filter((c) => c.name.startsWith('paint-'))) {
      const geometry = (child as Mesh).geometry;
      const position = geometry.getAttribute('position');
      const color = geometry.getAttribute('color');
      const index = geometry.getIndex();
      const at = (i: number): Vector3 =>
        new Vector3(position.getX(i), position.getY(i), position.getZ(i));
      const count = index ? index.count : position.count;
      for (let t = 0; t < count; t += 3) {
        const ids = [0, 1, 2].map((k) => (index ? index.getX(t + k) : t + k));
        const i0 = ids[0] as number;
        if (
          Math.abs(color.getX(i0) - paintColor.r) < 1e-3 &&
          Math.abs(color.getZ(i0) - paintColor.b) < 1e-3
        )
          out.push(ids.map(at));
      }
    }
    return out;
  }

  it('is painted flat on the road, face up, and only where a pad is', () => {
    const triangles = padTriangles();
    expect(triangles.length).toBe(pads.reduce((n, p) => n + padArms(p).length * 2, 0));
    for (const [a, b, c] of triangles as [Vector3, Vector3, Vector3][]) {
      const normal = b.clone().sub(a).cross(c.clone().sub(a));
      expect(normal.y, 'faces down: it would be culled').toBeGreaterThan(0);
    }
  });

  it('is drawn from the pieces: a course with no pads paints none', () => {
    const slice = loadTrack('slice');
    const none = buildRoad(slice, []).children.some((c) => {
      const color = (c as Mesh).geometry.getAttribute('color');
      for (let i = 0; i < color.count; i++)
        if (
          Math.abs(color.getX(i) - paintColor.r) < 1e-3 &&
          Math.abs(color.getZ(i) - paintColor.b) < 1e-3
        )
          return true;
      return false;
    });
    expect(none).toBe(false);
  });

  /** How the first pad looks from `distance` metres short of it, through a rig, in pixels. */
  function seen(rig: CameraRig, width: number, height: number, distance: number) {
    const pad = pads[0]!;
    const pose = cameraPose(track, pad.from - distance, 1.8, rig);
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
        inView: Math.abs(v.x) <= 1 && Math.abs(v.y) <= 1 && v.z < 1,
      };
    };
    const arms = padArms(pad);
    const points = arms.flat().map((p) => project(p.s, p.d));
    const near = [...arms[0]!, ...arms[1]!].map((p) => project(p.s, p.d));
    const span = (values: number[]) => Math.max(...values) - Math.min(...values);
    return {
      allInView: points.every((p) => p.inView),
      tall: span(points.map((p) => p.y)),
      nearWide: span(near.map((p) => p.x)),
    };
  }

  it('is readable from 3 s out at race speed, on a laptop screen and on a phone', () => {
    const out = RACE_SPEED * 3;
    const laptop = seen(LANDSCAPE_RIG, 1280, 720, out);
    expect(laptop.allInView).toBe(true);
    expect(laptop.tall).toBeGreaterThanOrEqual(30);
    expect(laptop.nearWide).toBeGreaterThanOrEqual(15);
    const phone = seen(PORTRAIT_RIG, 390, 844, out);
    expect(phone.allInView).toBe(true);
    expect(phone.tall).toBeGreaterThanOrEqual(30);
    expect(phone.nearWide).toBeGreaterThanOrEqual(15);
    // A phone on its side is a short screen with a rig of its own, tipped further down: the whole
    // pad is still in view from there, drawn no smaller than the landscape rig drew it on that phone.
    const sideways = seen(PHONE_LANDSCAPE_RIG, 844, 390, out);
    const before = seen(LANDSCAPE_RIG, 844, 390, out);
    expect(sideways.allInView).toBe(true);
    expect(sideways.tall).toBeGreaterThanOrEqual(before.tall);
    expect(sideways.nearWide).toBeGreaterThanOrEqual(before.nearWide);
  });
});
