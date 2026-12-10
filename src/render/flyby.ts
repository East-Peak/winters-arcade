import { edgeAt } from './widthPlacement';
import { toWorld } from '../track/query';
import type { Track } from '../track/types';
import type { CameraPose } from './camera';

/** The title flyby: five shots on a loop, each placed from where the bunch is. Render-only. */
export const SHOT_NAMES = ['roadside', 'head-on', 'overhead', 'low-rear', 'orbit', 'moto'] as const;
export type ShotName = (typeof SHOT_NAMES)[number];
/** Seconds per shot, in order: all between 5 and 7. */
export const SHOT_SECONDS: readonly number[] = [6, 5.5, 6.5, 5, 7, 6];
const CYCLE = SHOT_SECONDS.reduce((a, b) => a + b, 0);

export interface ShotAt {
  index: number;
  name: ShotName;
  /** Seconds since the shot began. */
  local: number;
  duration: number;
}

/** Which shot is on at `time` seconds, and how far into it. */
export function shotAt(time: number): ShotAt {
  let t = ((time % CYCLE) + CYCLE) % CYCLE;
  for (let index = 0; index < SHOT_SECONDS.length; index++) {
    const duration = SHOT_SECONDS[index]!;
    if (t < duration) return { index, name: SHOT_NAMES[index]!, local: t, duration };
    t -= duration;
  }
  return { index: 0, name: 'roadside', local: 0, duration: SHOT_SECONDS[0]! };
}

export interface RiderPlace {
  s: number;
  d: number;
}

export interface Bunch {
  leader: RiderPlace;
  tail: RiderPlace;
  center: RiderPlace;
  /** Speed of the bunch, metres per second. */
  v: number;
  /** The referee's moto, which rides ahead of the bunch (the moto shot is anchored on it). */
  moto?: RiderPlace;
}

/** Riders within this many metres behind the leader are the bunch. */
const GROUP_REACH = 30;

/** The front, the back and the middle of the leader's group (a straggler far behind is not in the shot). */
export function bunchOf(all: readonly RiderPlace[], v: number, moto?: RiderPlace): Bunch {
  let leader = all[0] ?? { s: 0, d: 0 };
  for (const r of all) if (r.s > leader.s) leader = r;
  const riders = all.filter((r) => r.s >= leader.s - GROUP_REACH);
  let tail = leader;
  let s = 0;
  let d = 0;
  for (const r of riders) {
    if (r.s < tail.s) tail = r;
    s += r.s;
    d += r.d;
  }
  const n = Math.max(1, riders.length);
  return {
    leader: { s: leader.s, d: leader.d },
    tail: { s: tail.s, d: tail.d },
    center: { s: s / n, d: d / n },
    v,
    ...(moto ? { moto: { s: moto.s, d: moto.d } } : {}),
  };
}

export interface ShotPlan {
  /** A point on the road the roadside camera is set at; null for the shots that follow the bunch. */
  anchorS: number | null;
}

/** Decide what a shot needs fixed at its cut: the roadside camera stands where the bunch will be mid-shot. */
export function planShot(name: ShotName, bunch: Bunch, duration: number): ShotPlan {
  return { anchorS: name === 'roadside' ? bunch.center.s + (bunch.v * duration) / 2 : null };
}

/**
 * Where the subject sits across the frame. On a wide screen the title is a lower-third on the
 * left, so subjects live in the right two thirds (centred at 2/3 across); on a tall screen the
 * logo is at the top and the buttons at the bottom, so subjects stay in the middle band.
 */
function framed(pose: CameraPose, aspect: number): CameraPose {
  if (aspect < 1) return pose;
  const fx = pose.target.x - pose.position.x;
  const fz = pose.target.z - pose.position.z;
  const flat = Math.hypot(fx, fz) || 1;
  const distance = Math.hypot(fx, pose.target.y - pose.position.y, fz);
  // Half the view's width at the subject's distance (the camera's fov is the vertical one).
  const half = distance * Math.tan((pose.fov * Math.PI) / 360) * aspect;
  // The camera's right on the ground: forward turned a quarter turn clockwise seen from above.
  const rx = -fz / flat;
  const rz = fx / flat;
  // Looking left of the subject puts it right of centre: 2/3 across is a third of the half width.
  const shift = -half / 3;
  return {
    ...pose,
    target: {
      x: pose.target.x + rx * shift,
      y: pose.target.y,
      z: pose.target.z + rz * shift,
    },
  };
}

/** The camera for a shot `local` seconds in: the bunch as it is now, and the plan made at the cut. */
export function flybyPose(
  track: Track,
  name: ShotName,
  local: number,
  bunch: Bunch,
  plan: ShotPlan,
  aspect = 16 / 9,
): CameraPose {
  // A point `along` metres up the road from s, `side` metres to its right, `up` above it.
  const place = (s: number, d: number, along: number, side: number, up: number) => {
    const p = toWorld(track, s, d);
    const { heading } = p;
    return {
      x: p.x + Math.sin(heading) * along + Math.cos(heading) * side,
      y: p.y + up,
      z: p.z - Math.cos(heading) * along + Math.sin(heading) * side,
    };
  };
  switch (name) {
    case 'roadside': {
      const s = plan.anchorS ?? bunch.center.s;
      return {
        position: place(s, 0, 0, edgeAt(track, s, 1) + 6, 1.3),
        target: place(s, 0, 0, 0, 1.1),
        fov: 38,
      };
    }
    case 'head-on': {
      // Ahead of the leader and backing away from it, a touch closer as the shot goes on.
      const lead = bunch.leader;
      return framed(
        {
          position: place(lead.s, lead.d * 0.5, 6.8 - local * 0.2, 0, 1.4),
          target: place(bunch.center.s, bunch.center.d, 0, 0, 1.1),
          fov: 50,
        },
        aspect,
      );
    }
    case 'overhead': {
      const c = bunch.center;
      return framed(
        {
          position: place(c.s, c.d, -3 + local * 0.4, 6 - local * 0.2, 11),
          target: place(c.s, c.d, 0, 0, 0.5),
          fov: 50,
        },
        aspect,
      );
    }
    case 'low-rear': {
      const t = bunch.tail;
      return framed(
        {
          position: place(t.s, t.d, -2.6, 0.9, 0.45),
          target: place(t.s, t.d, 9, 0, 1.0),
          fov: 64,
        },
        aspect,
      );
    }
    case 'moto': {
      // From ahead of the moto, low, looking back at it: the ref up close, the bunch coming on
      // behind it down the road.
      const m = bunch.moto ?? bunch.leader;
      return framed(
        {
          position: place(m.s, m.d * 0.5, 9 - local * 0.3, 0, 1.5),
          target: place(m.s, m.d, 0, 0, 1.4),
          fov: 46,
        },
        aspect,
      );
    }
    case 'orbit': {
      const l = bunch.leader;
      const radius = 7.5;
      const angle = 0.25 + local * 0.45;
      const lead = place(l.s, l.d, 0, 0, 0);
      const around = place(l.s, l.d, -Math.cos(angle) * radius, Math.sin(angle) * radius, 2.3);
      return framed(
        { position: around, target: { x: lead.x, y: lead.y + 1.2, z: lead.z }, fov: 50 },
        aspect,
      );
    }
  }
}

export interface FlybyDirector {
  /** The camera at `time` seconds, planning each shot afresh at its cut. */
  pose(track: Track, time: number, bunch: Bunch, aspect?: number): CameraPose;
  shot(): ShotAt;
}

export function createFlybyDirector(): FlybyDirector {
  let current: ShotAt = shotAt(0);
  let plan: ShotPlan = { anchorS: null };
  let planned = -1;
  let cycle = -1;
  // The speed the bunch is really riding, from where it has been, smoothed: the reported speed is
  // one rider's and the roadside camera has to be where the whole bunch will arrive.
  let seenAt: { t: number; s: number } | null = null;
  let speed: number | null = null;
  return {
    pose(track, time, reported, aspect = 16 / 9) {
      if (seenAt && time > seenAt.t) {
        const instant = (reported.center.s - seenAt.s) / (time - seenAt.t);
        speed = speed === null ? instant : speed * 0.9 + instant * 0.1;
      }
      seenAt = { t: time, s: reported.center.s };
      const bunch = { ...reported, v: speed !== null && speed > 0.5 ? speed : reported.v };
      const now = shotAt(time);
      const turn = Math.floor(time / CYCLE);
      if (now.index !== planned || turn !== cycle) {
        planned = now.index;
        cycle = turn;
        plan = planShot(now.name, bunch, now.duration);
      }
      current = now;
      return flybyPose(track, now.name, now.local, bunch, plan, aspect);
    },
    shot: () => current,
  };
}
