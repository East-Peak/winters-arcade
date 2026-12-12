import { describe, expect, it } from 'vitest';
import { loadTrack, sampleAt, toWorld } from '../track';
import { TEST_CAMERAS, testCameraPose } from './testCameras';

const track = loadTrack('slice');

function frame(s: number, d: number) {
  const rider = toWorld(track, s, d);
  const { heading } = sampleAt(track, s);
  const forward = { x: Math.sin(heading), z: -Math.cos(heading) };
  const right = { x: Math.cos(heading), z: Math.sin(heading) };
  return { rider, forward, right };
}
const dot = (a: { x: number; z: number }, bx: number, bz: number): number => a.x * bx + a.z * bz;

describe('test cameras', () => {
  it('names the road and roadside inspection views', () => {
    expect([...TEST_CAMERAS]).toEqual([
      'side',
      'front',
      'heli',
      'low',
      'wide',
      'street-left',
      'street-right',
    ]);
  });

  it('side: beside the road on the right, low, looking across it so the bunch passes left to right', () => {
    for (const s of [100, 700, 1300]) {
      const { rider, forward, right } = frame(s, 0);
      const pose = testCameraPose(track, 'side', s, 0);
      const off = { x: pose.position.x - rider.x, z: pose.position.z - rider.z };
      expect(dot(off, right.x, right.z)).toBeGreaterThan(track.roadWidth / 2);
      expect(Math.abs(dot(off, forward.x, forward.z))).toBeLessThan(2.5);
      expect(pose.position.y - rider.y).toBeLessThan(3);
      const look = { x: pose.target.x - pose.position.x, z: pose.target.z - pose.position.z };
      expect(dot(look, right.x, right.z)).toBeLessThan(0); // looking toward the road
      expect(Math.abs(dot(look, forward.x, forward.z))).toBeLessThan(
        Math.abs(dot(look, right.x, right.z)),
      );
    }
  });

  it('front: ahead of the player, at head height, looking back at the bunch', () => {
    for (const s of [100, 700, 1300]) {
      const { rider, forward } = frame(s, 0);
      const pose = testCameraPose(track, 'front', s, 0);
      expect(
        dot({ x: pose.position.x - rider.x, z: pose.position.z - rider.z }, forward.x, forward.z),
      ).toBeGreaterThan(8);
      expect(pose.position.y - rider.y).toBeLessThan(4);
      const look = { x: pose.target.x - pose.position.x, z: pose.target.z - pose.position.z };
      expect(dot(look, forward.x, forward.z)).toBeLessThan(0);
    }
  });

  it('heli: high overhead, behind and to one side, looking down at the bunch', () => {
    const { rider } = frame(700, 0);
    const pose = testCameraPose(track, 'heli', 700, 0);
    expect(pose.position.y - rider.y).toBeGreaterThan(15);
    expect(pose.target.y).toBeLessThan(pose.position.y - 10);
  });

  it('wide: far above and behind, off to the right, looking along the road for 100 m ahead, so a stretch shows whole', () => {
    for (const s of [700, 1300]) {
      const { rider, forward, right } = frame(s, 0);
      const pose = testCameraPose(track, 'wide', s, 0);
      expect(pose.position.y - rider.y).toBeGreaterThan(40);
      const off = { x: pose.position.x - rider.x, z: pose.position.z - rider.z };
      expect(dot(off, forward.x, forward.z)).toBeLessThan(-30);
      expect(dot(off, right.x, right.z)).toBeGreaterThan(20);
      const look = { x: pose.target.x - rider.x, z: pose.target.z - rider.z };
      expect(dot(look, forward.x, forward.z)).toBeGreaterThan(60);
    }
  });

  it('low: a hand above the road by the rear wheel, looking up the bunch', () => {
    for (const s of [100, 700, 1300]) {
      const { rider, forward } = frame(s, 0);
      const pose = testCameraPose(track, 'low', s, 0);
      expect(pose.position.y - rider.y).toBeLessThan(1);
      expect(pose.position.y - rider.y).toBeGreaterThan(0);
      const off = { x: pose.position.x - rider.x, z: pose.position.z - rider.z };
      expect(dot(off, forward.x, forward.z)).toBeLessThan(0);
      expect(Math.hypot(off.x, off.z)).toBeLessThan(4);
      const look = { x: pose.target.x - pose.position.x, z: pose.target.z - pose.position.z };
      expect(dot(look, forward.x, forward.z)).toBeGreaterThan(3);
    }
  });

  it('follows the player laterally', () => {
    const a = testCameraPose(track, 'heli', 700, -3);
    const b = testCameraPose(track, 'heli', 700, 3);
    expect(Math.hypot(a.position.x - b.position.x, a.position.z - b.position.z)).toBeGreaterThan(3);
  });
});
it.each(['street-left', 'street-right'] as const)(
  '%s frames roadside details from the road, independent of the rider lane',
  (camera) => {
    const pose = testCameraPose(track, camera, 700, 0);
    const other = testCameraPose(track, camera, 700, 3);
    expect(pose).toEqual(other);
    const { rider, right } = frame(700, 0);
    const off = { x: pose.target.x - rider.x, z: pose.target.z - rider.z };
    expect(dot(off, right.x, right.z)).toBeCloseTo(camera === 'street-left' ? -13 : 13);
    expect(pose.fov).toBeGreaterThan(50);
  },
);
