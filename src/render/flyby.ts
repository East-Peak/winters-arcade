import { sampleAt, toWorld } from '../track/query';
import type { Track } from '../track/types';
import type { CameraPose } from './camera';

/** The title flyby: five shots on a loop, each placed from where the bunch is. Render-only. */
export const SHOT_NAMES = ['roadside', 'head-on', 'overhead', 'low-rear', 'orbit'] as const;
export type ShotName = (typeof SHOT_NAMES)[number];
/** Seconds per shot, in order: all between 5 and 7. */
export const SHOT_SECONDS: readonly number[] = [6, 5.5, 6.5, 5, 7];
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
}

/** The front, the back and the middle of a set of riders. */
export function bunchOf(riders: readonly RiderPlace[], v: number): Bunch {
  let leader = riders[0] ?? { s: 0, d: 0 };
  let tail = leader;
  let s = 0;
  let d = 0;
  for (const r of riders) {
    if (r.s > leader.s) leader = r;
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

/** The camera for a shot `local` seconds in: the bunch as it is now, and the plan made at the cut. */
export function flybyPose(
  track: Track,
  name: ShotName,
  local: number,
  bunch: Bunch,
  plan: ShotPlan,
): CameraPose {
  // A point `along` metres up the road from s, `side` metres to its right, `up` above it.
  const place = (s: number, d: number, along: number, side: number, up: number) => {
    const { heading } = sampleAt(track, s);
    const p = toWorld(track, s, d);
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
        position: place(s, 0, 0, track.roadWidth / 2 + 6, 1.3),
        target: place(s, 0, 0, 0, 1.1),
        fov: 38,
      };
    }
    case 'head-on': {
      // Ahead of the leader and backing away from it, a touch closer as the shot goes on.
      const lead = bunch.leader;
      return {
        position: place(lead.s, lead.d * 0.5, 17 - local * 0.9, 0, 1.5),
        target: place(bunch.center.s, bunch.center.d, 0, 0, 1.1),
        fov: 46,
      };
    }
    case 'overhead': {
      const c = bunch.center;
      return {
        position: place(c.s, c.d, -9 + local * 0.6, 10 - local * 0.5, 22),
        target: place(c.s, c.d, 2, 0, 0.5),
        fov: 52,
      };
    }
    case 'low-rear': {
      const t = bunch.tail;
      return {
        position: place(t.s, t.d, -2.6, 0.9, 0.45),
        target: place(t.s, t.d, 9, 0, 1.0),
        fov: 64,
      };
    }
    case 'orbit': {
      const l = bunch.leader;
      const radius = 7.5;
      const angle = 0.25 + local * 0.45;
      const lead = place(l.s, l.d, 0, 0, 0);
      const around = place(l.s, l.d, -Math.cos(angle) * radius, Math.sin(angle) * radius, 2.3);
      return { position: around, target: { x: lead.x, y: lead.y + 1.2, z: lead.z }, fov: 50 };
    }
  }
}

export interface FlybyDirector {
  /** The camera at `time` seconds, planning each shot afresh at its cut. */
  pose(track: Track, time: number, bunch: Bunch): CameraPose;
  shot(): ShotAt;
}

export function createFlybyDirector(): FlybyDirector {
  let current: ShotAt = shotAt(0);
  let plan: ShotPlan = { anchorS: null };
  let planned = -1;
  let cycle = -1;
  return {
    pose(track, time, bunch) {
      const now = shotAt(time);
      const turn = Math.floor(time / CYCLE);
      if (now.index !== planned || turn !== cycle) {
        planned = now.index;
        cycle = turn;
        plan = planShot(now.name, bunch, now.duration);
      }
      current = now;
      return flybyPose(track, now.name, now.local, bunch, plan);
    },
    shot: () => current,
  };
}
