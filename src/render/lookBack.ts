import type { ScreenState } from '../app/screenFlow';
import { sampleAt, toWorld } from '../track/query';
import type { Track } from '../track/types';
import { cameraPose, type CameraPose, type CameraRig } from './camera';

export type LookBackScreen = ScreenState;

/**
 * The glance back: from above the rider, looking down the course. The rider is not in the picture,
 * and nor is anyone in front of them: in a bunch, a camera up the road looked at the riders ahead
 * and hid the ones behind. It stands above head height because at eye level a rider on the wheel
 * filled half the frame; from here a wheel two metres back passes under the picture and the gaps
 * behind it are plain.
 */
export const LOOK_BACK = {
  /** How far behind the rider's middle the camera stands, metres. */
  behind: 0.3,
  /** How high it stands above the road, metres: over the heads of the riders on the wheel. */
  height: 3.4,
  /** How far back down the road it looks, metres: with the lens, about ten seconds of road is in frame. */
  lookBehind: 30,
  /** The lens, degrees: wider than the chase camera's landscape, so the road behind reaches the frame's edge. */
  fov: 58,
} as const;

/** The turn round, each way, in seconds of presentation time: quick, never a cut and never a swing. */
export const LOOK_BACK_SECONDS = 0.15;

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** Moves the blend (0 chase view, 1 look-back) toward its goal by `dt` seconds of the turn. */
export function stepLookBack(amount: number, wanted: boolean, dt: number): number {
  if (!(dt > 0)) return amount;
  const step = dt / LOOK_BACK_SECONDS;
  return wanted ? Math.min(1, amount + step) : Math.max(0, amount - step);
}

/** Looking back is for a race being ridden: not the title, pause menu, finish, podium, results or a cinematic camera. */
export function lookBackWanted(held: boolean, screen: LookBackScreen, cinematic: boolean): boolean {
  return held && screen === 'racing' && !cinematic;
}

/**
 * The point `back` metres down the course from lap distance `s`, `lateral` across it. Where the road
 * runs out behind the start line it carries straight on, so the view at the line still looks away.
 */
function behind(track: Track, s: number, back: number, lateral: number) {
  const p = toWorld(track, Math.max(0, s - back), lateral);
  const short = back - Math.max(0, s);
  if (!(short > 0)) return p;
  const { heading } = sampleAt(track, 0);
  return {
    ...p,
    x: p.x - Math.sin(heading) * short,
    z: p.z + Math.cos(heading) * short,
  };
}

/**
 * The camera `blend` of the way from the chase view (0) to the look-back view (1). The same road
 * following as the chase camera, with the same yaw: the camera comes forward to just behind the
 * rider, a little above head height, and the point it looks at moves from up the road to down it. It
 * never passes through the rider.
 */
export function lookBackPose(
  track: Track,
  s: number,
  lateral: number,
  rig: CameraRig,
  blend: number,
): CameraPose {
  if (!(blend > 0)) return cameraPose(track, s, lateral, rig);
  const t = Math.min(1, blend);
  const k = t * t * (3 - 2 * t);
  const yaw = sampleAt(track, s + rig.yawLead).heading;
  const rider = toWorld(track, s, lateral * rig.lateralFollow);
  const back = lerp(rig.back, LOOK_BACK.behind, k);
  const look = lerp(rig.lookAhead, -LOOK_BACK.lookBehind, k);
  const across = lateral * rig.lateralFollow * 0.5;
  const at = look >= 0 ? toWorld(track, s + look, across) : behind(track, s, -look, across);
  return {
    position: {
      x: rider.x - Math.sin(yaw) * back,
      y: rider.y + lerp(rig.height, LOOK_BACK.height, k),
      z: rider.z + Math.cos(yaw) * back,
    },
    target: { x: at.x, y: at.y + 1, z: at.z },
    fov: lerp(rig.fov, LOOK_BACK.fov, k),
  };
}
