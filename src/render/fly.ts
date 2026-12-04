import { sampleAt, type Track } from '../track';

/**
 * The fly camera (`?fly`): a free camera for looking the world over without racing through it. Pure
 * here: where it is, how keys and drags move it, and where on the course it stands, so a screenshot
 * can say "2,340 m, 12 m left". The page (ui/flyMode.ts) reads the keys and draws the readout.
 */

export interface FlyPose {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** Radians: 0 looks down -z, growing to the right. */
  readonly yaw: number;
  /** Radians: 0 level, positive up. */
  readonly pitch: number;
}

export interface FlyKeys {
  readonly forward: number;
  readonly right: number;
  readonly up: number;
  readonly fast: boolean;
}

/** Metres a second, and how many times that with the fast key held. */
const SPEED = 20;
const FAST = 5;
/** Radians a dragged pixel turns the view. */
const TURN = 0.004;
const MAX_PITCH = 1.5;

const direction = (pose: FlyPose): { x: number; y: number; z: number } => ({
  x: Math.sin(pose.yaw) * Math.cos(pose.pitch),
  y: Math.sin(pose.pitch),
  z: -Math.cos(pose.yaw) * Math.cos(pose.pitch),
});

/** A point a metre ahead of the camera, to look at. */
export function flyTarget(pose: FlyPose): { x: number; y: number; z: number } {
  const d = direction(pose);
  return { x: pose.x + d.x, y: pose.y + d.y, z: pose.z + d.z };
}

/** The pose after `dt` seconds of the held keys: forward follows the view, right and up do not tilt. */
export function stepFly(pose: FlyPose, keys: FlyKeys, dt: number): FlyPose {
  if (keys.forward === 0 && keys.right === 0 && keys.up === 0) return pose;
  const move = SPEED * (keys.fast ? FAST : 1) * dt;
  const d = direction(pose);
  return {
    ...pose,
    x: pose.x + (d.x * keys.forward + Math.cos(pose.yaw) * keys.right) * move,
    y: pose.y + (d.y * keys.forward + keys.up) * move,
    z: pose.z + (d.z * keys.forward + Math.sin(pose.yaw) * keys.right) * move,
  };
}

/** The pose after a drag of `dx`, `dy` pixels: the hand pulls the world, so right looks left and down looks up. */
export function turnFly(pose: FlyPose, dx: number, dy: number): FlyPose {
  return {
    ...pose,
    yaw: pose.yaw - dx * TURN,
    pitch: Math.max(-MAX_PITCH, Math.min(MAX_PITCH, pose.pitch + dy * TURN)),
  };
}

export interface FlySpot {
  /** Lap distance of the nearest point of the road, metres. */
  readonly s: number;
  /** Metres right of the centerline there (negative = left). */
  readonly lateral: number;
}

/** Where on the course the point `x`, `z` is: the nearest of the lap's centerline, and which side. */
export function locate(track: Track, x: number, z: number): FlySpot {
  const dist = (s: number): number => {
    const c = sampleAt(track, s);
    return (c.x - x) ** 2 + (c.z - z) ** 2;
  };
  let best = 0;
  for (let s = 0; s <= track.length; s += 10) if (dist(s) < dist(best)) best = s;
  const coarse = best;
  for (let s = Math.max(0, coarse - 10); s <= Math.min(track.length, coarse + 10); s += 0.5)
    if (dist(s) < dist(best)) best = s;
  const c = sampleAt(track, best);
  return {
    s: best,
    lateral: (x - c.x) * Math.cos(c.heading) + (z - c.z) * Math.sin(c.heading),
  };
}

/** A pose over the road for looking at lap distance `s`: a little short of it, above, looking up the road and down a touch. */
export function overRoad(track: Track, s: number, height = 5): FlyPose {
  const at = Math.max(0, Math.min(track.length, s));
  const back = sampleAt(track, Math.max(0, at - 12));
  const here = sampleAt(track, at);
  const [dx, dz] =
    at > 12
      ? [here.x - back.x, here.z - back.z]
      : [Math.sin(here.heading), -Math.cos(here.heading)];
  return { x: back.x, y: back.y + height, z: back.z, yaw: Math.atan2(dx, -dz), pitch: -0.2 };
}

const whole = (n: number): string => Math.round(n).toLocaleString('en-US');

/** "winters · 2,340 m · 12 m left · 6 m up": the readout, and what goes under a screenshot. */
export function describeFly(course: string, spot: FlySpot, height: number): string {
  const off = Math.round(Math.abs(spot.lateral));
  const side = off === 0 ? 'on the road' : `${off} m ${spot.lateral < 0 ? 'left' : 'right'}`;
  return `${course} · ${whole(spot.s)} m · ${side} · ${whole(height)} m up`;
}

/** A file name that sorts by place along the course: "winters-2340m-L12.png". */
export function shotName(course: string, spot: FlySpot): string {
  const off = Math.round(Math.abs(spot.lateral));
  const side = off === 0 ? 'C' : `${spot.lateral < 0 ? 'L' : 'R'}${off}`;
  return `${course}-${String(Math.round(spot.s)).padStart(4, '0')}m-${side}.png`;
}
