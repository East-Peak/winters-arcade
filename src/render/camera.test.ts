import { describe, expect, it } from 'vitest';
import { loadSliceTrack, sampleAt, toWorld } from '../track';
import { cameraPose, LANDSCAPE_RIG, PORTRAIT_RIG, rigForAspect } from './camera';

const track = loadSliceTrack();

describe('chase camera', () => {
  it('uses the portrait rig on tall screens and the landscape rig otherwise', () => {
    expect(rigForAspect(390 / 844)).toBe(PORTRAIT_RIG);
    expect(rigForAspect(16 / 9)).toBe(LANDSCAPE_RIG);
  });

  it('sits above and behind the rider, looking up the road', () => {
    for (const rig of [LANDSCAPE_RIG, PORTRAIT_RIG]) {
      for (const s of [50, 700, 1340, 1800]) {
        const pose = cameraPose(track, s, 1.8, rig);
        const rider = toWorld(track, s, 1.8);
        const { heading } = sampleAt(track, s);
        const forward = { x: Math.sin(heading), z: -Math.cos(heading) };
        const behind =
          (rider.x - pose.position.x) * forward.x + (rider.z - pose.position.z) * forward.z;
        const ahead = (pose.target.x - rider.x) * forward.x + (pose.target.z - rider.z) * forward.z;
        expect(pose.position.y).toBeGreaterThan(rider.y + 5);
        expect(behind).toBeGreaterThan(3);
        expect(ahead).toBeGreaterThan(5);
      }
    }
  });

  it('turns with the road before the rider reaches the bend', () => {
    // On the descent's left sweep the camera's yaw leads the rider's own heading.
    const s = 1300;
    const pose = cameraPose(track, s, 1.8, LANDSCAPE_RIG);
    const rider = toWorld(track, s, 1.8 * LANDSCAPE_RIG.lateralFollow);
    const yaw = Math.atan2(rider.x - pose.position.x, -(rider.z - pose.position.z));
    const lead = yaw - sampleAt(track, s).heading;
    expect(sampleAt(track, s + LANDSCAPE_RIG.yawLead).curvature).toBeLessThan(0);
    expect(lead).toBeLessThan(0);
  });

  it('follows the rider across the road only partially, so steering reads on screen', () => {
    const left = cameraPose(track, 500, -3, LANDSCAPE_RIG);
    const right = cameraPose(track, 500, 3, LANDSCAPE_RIG);
    const shift = Math.hypot(
      right.position.x - left.position.x,
      right.position.z - left.position.z,
    );
    expect(shift).toBeGreaterThan(1);
    expect(shift).toBeLessThan(6 * 0.8);
  });

  it('stays valid past the end of the course', () => {
    const pose = cameraPose(track, track.length + 50, 0, PORTRAIT_RIG);
    expect(Object.values(pose.position).every(Number.isFinite)).toBe(true);
    expect(Object.values(pose.target).every(Number.isFinite)).toBe(true);
  });
});
