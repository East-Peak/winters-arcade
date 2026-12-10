import { autopilot } from './autopilot';
import type { FrameView } from '../render/view';
import { GAME } from '../game/config';
import { stepRace } from '../game/race';
import type { Race } from '../game/types';
import type { Track } from '../track';
import { TEST_CAMERAS, type TestCamera } from '../render/testCameras';

export interface Look {
  at: number | null;
  seconds: number;
  position: number;
  camera: TestCamera | null;
  hud: boolean;
  freeze: boolean;
  racer: boolean;
  intro: boolean;
  lesson: string | null;
  step: number;
}
/** Inspection is opt-in; finite bounds also prevent a typo from hanging boot. */
export function parseLook(params: URLSearchParams, allowed: boolean): Look | null {
  if (!allowed || !['at', 'lesson', 'look'].some((key) => params.has(key))) return null;
  const number = (key: string, fallback: number, max: number): number => {
    const raw = params.get(key);
    const n = Number(raw);
    return raw !== null && raw.trim() && Number.isFinite(n) && n >= 0 ? Math.min(n, max) : fallback;
  };
  const cam = params.get('cam');
  return {
    at: params.has('at') ? number('at', 0, 1e6) : null,
    seconds: number('t', 0, 120),
    position: Math.max(1, Math.floor(number('pos', 1, 40))),
    camera:
      cam === 'high'
        ? 'heli'
        : TEST_CAMERAS.includes(cam as TestCamera)
          ? (cam as TestCamera)
          : null,
    hud: params.get('hud') !== '0',
    freeze: params.has('freeze') && params.get('freeze') !== '0',
    racer: params.get('look') === 'racer',
    intro: params.get('look') === 'intro',
    lesson: params.has('lesson') ? params.get('tutorial') : null,
    step: Math.floor(number('step', 0, 100)),
  };
}

/** Fresh-race placement only. No simulation tuning or golden state changes. */
export function setupLookRace(race: Race, track: Track, look: Look): Race {
  let placed = race;
  if (look.at !== null) {
    const playerSlot = Math.min(race.riders.length, look.position) - 1;
    const distance = (slot: number): number => -Math.floor(slot / 3) * 3 - (slot % 3) * 0.2;
    const origin = Math.min(look.at, track.length - 1) - distance(playerSlot);
    let other = 0;
    const riders = race.riders.map((rider) => {
      const slot = rider.isPlayer ? playerSlot : other++;
      const rank = !rider.isPlayer && slot >= playerSlot ? slot + 1 : slot;
      return { ...rider, s: origin + distance(rank), d: 0.8 + (rank % 3) * 0.9 };
    });
    placed = { ...race, riders, moto: { ...race.moto, s: riders[0]!.s + race.moto.offset } };
  }
  const ticks = Math.floor(look.seconds / GAME.dt + 1e-9);
  for (let i = 0; i < ticks && placed.phase === 'racing'; i++) {
    placed = stepRace(
      placed,
      look.intro ? autopilot(track, placed) : { steer: 0, action: false },
      track,
    );
  }
  return placed;
}

export const lookReady = (drawn: boolean, pending: number, contextLost: boolean): boolean =>
  drawn && pending === 0 && !contextLost;

/** The RACER overlay owns a second WebGL canvas; count both renderers. */
export function lookCost(
  race: { calls: number; triangles: number },
  preview?: Record<string, string | undefined>,
) {
  return {
    calls: race.calls + Number(preview?.['calls'] ?? 0),
    triangles: race.triangles + Number(preview?.['triangles'] ?? 0),
  };
}

export function lookStorage(
  inspecting: boolean,
  storage: Pick<Storage, 'getItem' | 'setItem'>,
): Pick<Storage, 'getItem' | 'setItem'> {
  return inspecting ? { getItem: () => null, setItem: () => undefined } : storage;
}

/** Inspection formation may straddle a closed course's start line. Sim rank stays unwrapped. */
export function lookFrame(view: FrameView, track: Track): FrameView {
  if (!track.course.loop) return view;
  const wrap = (s: number): number =>
    s < 0 ? ((s % track.length) + track.length) % track.length : s;
  return {
    ...view,
    riders: view.riders.map((r) => ({ ...r, s: wrap(r.s) })),
    moto: { ...view.moto, s: wrap(view.moto.s) },
  };
}
