import { sampleAt, toWorld } from '../track/query';
import { type Track } from '../track/types';

export interface CameraRig {
  /** How far behind the rider the camera sits, along the road. */
  back: number;
  height: number;
  /** How far up the road the camera looks. */
  lookAhead: number;
  /** The camera's yaw follows the road's heading this far ahead of the rider. */
  yawLead: number;
  /** Fraction of the rider's lateral offset the camera follows (1 = locked on). */
  lateralFollow: number;
  fov: number;
}

/** Landscape: wide, lower, more road ahead. */
export const LANDSCAPE_RIG: CameraRig = {
  back: 12,
  height: 10.5,
  lookAhead: 12,
  yawLead: 16,
  lateralFollow: 0.5,
  fov: 50,
};
/**
 * Portrait: the thumbs own the bottom third of a phone held upright, so the rider is framed about
 * two thirds of the way down, above them. The camera stands as far back as the landscape one and a
 * little higher, and looks only a short way past the rider: that tips it down far enough to lift
 * the rider up the screen while the road ahead still shows under the top bars, and it leaves a few
 * metres of road behind the rider in the picture for the riders on their wheel.
 */
export const PORTRAIT_RIG: CameraRig = {
  back: 12,
  height: 12,
  lookAhead: 5.9,
  yawLead: 16,
  lateralFollow: 0.7,
  fov: 62,
};

export function rigForAspect(aspect: number): CameraRig {
  return aspect < 1 ? PORTRAIT_RIG : LANDSCAPE_RIG;
}

/**
 * How far down the screen (0 top, 1 bottom) a rig draws a point `ahead` metres up the road from
 * the rider and `up` metres above it, on a flat, straight road. The camera does not roll, so this
 * holds wherever across the road the point is. The phone layout asks it where the rider is.
 */
export function flatRoadDown(rig: CameraRig, ahead: number, up: number): number {
  const pitch = Math.atan2(rig.height - 1, rig.back + rig.lookAhead);
  const below = Math.atan2(rig.height - up, rig.back + ahead);
  return 0.5 + Math.tan(below - pitch) / (2 * Math.tan((rig.fov * Math.PI) / 360));
}

export interface CameraPose {
  position: { x: number; y: number; z: number };
  target: { x: number; y: number; z: number };
  fov: number;
}

/**
 * The elevated three-quarter chase camera. It is a pure function of where the rider is:
 * the yaw comes from the road's heading a little way ahead, so the view swings gently
 * into each corner before the rider gets there and the next bend is always on screen.
 * No temporal smoothing means no lag, no drift and nothing to go wrong on a slow phone.
 */
export function cameraPose(track: Track, s: number, lateral: number, rig: CameraRig): CameraPose {
  const yaw = sampleAt(track, s + rig.yawLead).heading;
  const rider = toWorld(track, s, lateral * rig.lateralFollow);
  const ahead = toWorld(track, s + rig.lookAhead, lateral * rig.lateralFollow * 0.5);
  return {
    position: {
      x: rider.x - Math.sin(yaw) * rig.back,
      y: rider.y + rig.height,
      z: rider.z + Math.cos(yaw) * rig.back,
    },
    target: { x: ahead.x, y: ahead.y + 1, z: ahead.z },
    fov: rig.fov,
  };
}
