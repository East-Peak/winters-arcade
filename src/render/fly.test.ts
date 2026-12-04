import { describe, expect, it } from 'vitest';
import { loadTrack, sampleAt, toWorld } from '../track';
import { describeFly, flyTarget, locate, overRoad, shotName, stepFly, turnFly } from './fly';

const track = loadTrack('slice');
const still = { forward: 0, right: 0, up: 0, fast: false };

describe('the fly camera moves the way it looks', () => {
  const level = { x: 0, y: 5, z: 0, yaw: 0, pitch: 0 };

  it('looks down -z at yaw 0, and right of that as yaw grows', () => {
    const ahead = flyTarget(level);
    expect(ahead.z).toBeLessThan(level.z - 0.9);
    expect(flyTarget({ ...level, yaw: Math.PI / 2 }).x).toBeGreaterThan(0.9);
    expect(flyTarget({ ...level, pitch: 0.5 }).y).toBeGreaterThan(level.y);
  });

  it('flies 20 m a second forward, five times that held fast, and strafes right', () => {
    expect(stepFly(level, { ...still, forward: 1 }, 1).z).toBeCloseTo(-20, 5);
    expect(stepFly(level, { ...still, forward: 1, fast: true }, 1).z).toBeCloseTo(-100, 5);
    expect(stepFly(level, { ...still, right: 1 }, 0.5).x).toBeCloseTo(10, 5);
    expect(stepFly(level, { ...still, up: 1 }, 0.5).y).toBeCloseTo(15, 5);
  });

  it('follows the pitch when flying forward, and stays put with no keys', () => {
    const up = stepFly({ ...level, pitch: Math.PI / 6 }, { ...still, forward: 1 }, 1);
    expect(up.y).toBeCloseTo(15, 5);
    expect(stepFly(level, still, 1)).toEqual(level);
  });

  it('drags the world like a hand on it: pull right to look left, pull down to look up, never past straight up or down', () => {
    expect(turnFly(level, 100, 0).yaw).toBeLessThan(-0.3);
    expect(turnFly(level, 0, 100).pitch).toBeGreaterThan(0.3);
    expect(turnFly(level, 0, 9000).pitch).toBeLessThanOrEqual(1.5);
    expect(turnFly(level, 0, -9000).pitch).toBeGreaterThanOrEqual(-1.5);
  });
});

describe('the fly camera knows where it is on the course', () => {
  it('finds the lap distance and the side of the road under it', () => {
    for (const [s, lateral] of [
      [640, -7],
      [1210, 12],
      [90, 0],
    ] as const) {
      const p = toWorld(track, s, lateral);
      const found = locate(track, p.x, p.z);
      expect(Math.abs(found.s - s)).toBeLessThan(1.5);
      expect(found.lateral).toBeCloseTo(lateral, 0);
    }
  });

  it('starts over the road, above the tarmac, looking up the road', () => {
    const pose = overRoad(track, 800);
    const here = sampleAt(track, 800);
    const ahead = sampleAt(track, 830);
    expect(pose.y - here.y).toBeGreaterThan(3);
    const [dx, dz] = [ahead.x - pose.x, ahead.z - pose.z];
    const look = flyTarget(pose);
    const dot = ((look.x - pose.x) * dx + (look.z - pose.z) * dz) / Math.hypot(dx, dz);
    expect(dot).toBeGreaterThan(0.85);
    // Standing back from the spot it was asked for, so that spot is in the picture.
    expect(locate(track, pose.x, pose.z).s).toBeLessThan(800);
  });

  it('says where it is in words, and names a screenshot after the place', () => {
    expect(describeFly('winters', { s: 2340.4, lateral: -12.3 }, 6.2)).toBe(
      'winters · 2,340 m · 12 m left · 6 m up',
    );
    expect(describeFly('slice', { s: 15, lateral: 0.2 }, 30)).toBe(
      'slice · 15 m · on the road · 30 m up',
    );
    expect(shotName('winters', { s: 2340.4, lateral: -12.3 })).toBe('winters-2340m-L12.png');
    expect(shotName('slice', { s: 15, lateral: 30.6 })).toBe('slice-0015m-R31.png');
    expect(shotName('slice', { s: 15, lateral: 0.2 })).toBe('slice-0015m-C.png');
  });
});
