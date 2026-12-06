import { PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadTrack, sampleAt, toWorld, type Track } from '../track';
import { cameraPose, LANDSCAPE_RIG, PORTRAIT_RIG } from './camera';
import {
  LOOK_BACK_SECONDS,
  lookBackPose,
  lookBackWanted,
  stepLookBack,
  type LookBackScreen,
} from './lookBack';

const track = loadTrack('slice');

/** A flat, straight road due north, as in the chase camera's own framing tests. */
const flat: Track = {
  ...track,
  samples: track.samples.map((sample, i) => ({
    s: sample.s,
    x: 0,
    y: 0,
    z: -i * track.step,
    heading: 0,
    curvature: 0,
    grade: 0,
  })),
};

function lens(s: number, rig = LANDSCAPE_RIG, aspect = 16 / 9): PerspectiveCamera {
  const pose = lookBackPose(flat, s, 0, rig, 1);
  const camera = new PerspectiveCamera(pose.fov, aspect, 0.1, 600);
  camera.position.set(pose.position.x, pose.position.y, pose.position.z);
  camera.lookAt(pose.target.x, pose.target.y, pose.target.z);
  camera.updateMatrixWorld();
  return camera;
}
const screenOf = (camera: PerspectiveCamera, s: number, up: number, at: number) => {
  const p = toWorld(flat, s, 0);
  return new Vector3(p.x, p.y + up, p.z).project(camera).setZ(at);
};

describe('look-back pose', () => {
  it('at no blend is exactly the chase camera', () => {
    for (const rig of [LANDSCAPE_RIG, PORTRAIT_RIG]) {
      expect(lookBackPose(track, 700, 1.8, rig, 0)).toEqual(cameraPose(track, 700, 1.8, rig));
    }
  });

  it('at full blend stands over the rider, above head height, looking back down the road', () => {
    for (const s of [50, 700, 1340]) {
      const pose = lookBackPose(track, s, 1.8, LANDSCAPE_RIG, 1);
      const rider = toWorld(track, s, 1.8);
      const { heading } = sampleAt(track, s);
      const forward = { x: Math.sin(heading), z: -Math.cos(heading) };
      const ahead =
        (pose.position.x - rider.x) * forward.x + (pose.position.z - rider.z) * forward.z;
      const looks = (pose.target.x - rider.x) * forward.x + (pose.target.z - rider.z) * forward.z;
      // Behind the rider, so neither they nor a rider in front of them is in the way.
      expect(ahead).toBeLessThan(-0.2);
      expect(ahead).toBeGreaterThan(-2);
      expect(looks).toBeLessThan(-15);
      expect(pose.position.y - rider.y).toBeGreaterThan(1.5);
      expect(pose.position.y - rider.y).toBeLessThan(5);
    }
  });

  it('leaves the player out of the frame and has a chaser eight seconds back in it', () => {
    const pose = lookBackPose(track, 500, 1, LANDSCAPE_RIG, 1);
    const rider = toWorld(track, 500, 1);
    const view = { x: pose.target.x - pose.position.x, z: pose.target.z - pose.position.z };
    const toRider = { x: rider.x - pose.position.x, z: rider.z - pose.position.z };
    expect(view.x * toRider.x + view.z * toRider.z).toBeLessThan(0);
    // Ten metres a second for eight seconds.
    const chaser = screenOf(lens(500), 420, 1, 0);
    expect(Math.abs(chaser.x)).toBeLessThan(1);
    expect(Math.abs(chaser.y)).toBeLessThan(1);
    // A rider on the wheel passes under the picture: at eye level one filled half the frame.
    expect(pose.position.y - rider.y).toBeGreaterThan(3);
    // And one two seconds back.
    const near = screenOf(lens(500), 480, 1, 0);
    expect(Math.abs(near.x)).toBeLessThan(1);
    expect(Math.abs(near.y)).toBeLessThan(1);
  });

  it('keeps the road behind in view on a phone held upright too', () => {
    const camera = lens(500, PORTRAIT_RIG, 390 / 844);
    const far = screenOf(camera, 440, 1, 0);
    expect(Math.abs(far.y)).toBeLessThan(1);
  });

  it('turns with the road, as the chase camera does', () => {
    const s = 1300;
    const pose = lookBackPose(track, s, 0, LANDSCAPE_RIG, 1);
    const chase = cameraPose(track, s, 0, LANDSCAPE_RIG);
    const rider = toWorld(track, s, 0);
    const yaw = (p: { x: number; z: number }) => Math.atan2(p.x - rider.x, rider.z - p.z);
    // The camera stays on the chase camera's side of the rider, on the same line.
    const lead = yaw(chase.position) - yaw(pose.position);
    expect(Math.abs(Math.sin(lead / 2))).toBeLessThan(0.2);
  });

  it('is finite at the start line, where there is no road behind, and past the end', () => {
    for (const s of [0, 3, track.length + 60]) {
      const pose = lookBackPose(track, s, 0, LANDSCAPE_RIG, 1);
      expect(Object.values(pose.position).every(Number.isFinite)).toBe(true);
      expect(Object.values(pose.target).every(Number.isFinite)).toBe(true);
    }
    // At the line the view still looks away from the way the road runs, not at the rider.
    const pose = lookBackPose(flat, 0, 0, LANDSCAPE_RIG, 1);
    expect(pose.target.z).toBeGreaterThan(pose.position.z + 10);
  });

  it('never passes through the rider on the way round', () => {
    const rider = toWorld(flat, 500, 0);
    for (let t = 0; t <= 1; t += 0.05) {
      const pose = lookBackPose(flat, 500, 0, LANDSCAPE_RIG, t);
      expect(
        Math.hypot(pose.position.x - rider.x, pose.position.z - rider.z, pose.position.y - 1),
      ).toBeGreaterThan(0.9);
    }
  });
});

describe('look-back easing', () => {
  it('takes about a sixth of a second each way, on the clock it is handed', () => {
    expect(LOOK_BACK_SECONDS).toBeGreaterThan(0.1);
    expect(LOOK_BACK_SECONDS).toBeLessThan(0.2);
    let a = 0;
    for (let i = 0; i < 4; i++) a = stepLookBack(a, true, LOOK_BACK_SECONDS / 4);
    expect(a).toBeCloseTo(1, 6);
    for (let i = 0; i < 4; i++) a = stepLookBack(a, false, LOOK_BACK_SECONDS / 4);
    expect(a).toBeCloseTo(0, 6);
  });

  it('moves part of the way in one frame, never a hard cut, and clamps', () => {
    const a = stepLookBack(0, true, 1 / 60);
    expect(a).toBeGreaterThan(0);
    expect(a).toBeLessThan(0.5);
    expect(stepLookBack(0.9, true, 5)).toBe(1);
    expect(stepLookBack(0.1, false, 5)).toBe(0);
    expect(stepLookBack(0.4, true, 0)).toBe(0.4);
    expect(stepLookBack(0.4, true, -1)).toBe(0.4);
  });
});

describe('when looking back is allowed', () => {
  const screens: LookBackScreen[] = [
    'title',
    'racing',
    'paused',
    'finishing',
    'disqualified',
    'podium',
    'results',
  ];
  it('only while a race is being ridden, key held, no cinematic camera', () => {
    for (const screen of screens) {
      expect(lookBackWanted(true, screen, false), screen).toBe(screen === 'racing');
    }
    expect(lookBackWanted(false, 'racing', false)).toBe(false);
    expect(lookBackWanted(true, 'racing', true)).toBe(false);
  });
});
