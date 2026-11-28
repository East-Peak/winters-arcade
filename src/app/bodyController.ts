/**
 * The presentation controller for the player's body layer. It sits between the race (which it
 * only reads) and the page (which it paints through a port): each simulation step it learns what
 * the player's Legs and boosts are, and each display frame it advances the pure model in
 * `bodyFeel.ts` on presentation time and hands the layer what to draw. Nothing here feeds back
 * into the race.
 */
import type { Race } from '../game/types';
import type { Track } from '../track/types';
import { occurrences } from '../track/course';
import { FEEL, newBody, stepBody, type BodyState } from './bodyFeel';
import type { ScreenState } from './screenFlow';

/** What the layer draws this frame. */
export interface BodyPaint {
  /** The layer is on screen at all (racing, or fading out after the line). */
  readonly visible: boolean;
  /** The tunnel's strength, 0..1, already scaled for the phone and the finish fade. */
  readonly tunnel: number;
  /** The boost glow's strength, 0..1. */
  readonly glow: number;
  /** The glow is the launch-pad orange, not gold. */
  readonly padTone: boolean;
  /** The speed streaks' strength, 0..1 (none on a phone). */
  readonly streaks: number;
}

/** Dev aid: the display's Legs and boosts held where a check or a screenshot needs them. */
export interface BodyPin {
  readonly legs?: number;
  readonly stack?: number;
  readonly pad?: boolean;
}

export interface BodyPorts {
  paint(paint: BodyPaint): void;
  /** Legs at or under which the rider cannot push (`TUNING.effort.pushFloor`). */
  floor: number;
  /** A phone: a lighter layer. */
  compact: boolean;
  /** Is this place on a launch pad? (Where a boost was lit decides the glow's color.) */
  padAt(s: number): boolean;
  pin?: BodyPin | null;
}

export type BodyMode = 'racing' | 'over' | 'off';

export interface BodyController {
  /** One simulation step: the race before it and after it. */
  step(prev: Race, next: Race, pushHeld: boolean): void;
  /** One display frame at presentation time `nowMs`. */
  frame(nowMs: number, mode: BodyMode): void;
  pause(): void;
  resume(): void;
  /** A new race: everything starts over. */
  reset(): void;
}

/** Is a place on a launch pad of this course? */
export function padTest(track: Track): (s: number) => boolean {
  const pads = occurrences(track.course, 'pad');
  return (s) => pads.some((p) => s >= p.from && s <= p.to);
}

/** What the layer does on each screen: racing shows it, the line fades it, everything else hides it. */
export function bodyModeFor(screen: ScreenState): BodyMode {
  switch (screen) {
    case 'racing':
    case 'paused':
      return 'racing';
    case 'finishing':
    case 'disqualified':
      return 'over';
    default:
      return 'off';
  }
}

/** The longest gap between frames that counts as continuous time (a stalled tab is not owed). */
const MAX_FRAME_SECONDS = 0.25;

/**
 * `?legs=0.1&stack=2&pad=1` pin the display of Legs, boosts alight and a pad-lit burn. Only with
 * `?probe`: a shared link can never show a pinned body.
 */
export function parseBodyPin(params: URLSearchParams, probing: boolean): BodyPin | null {
  if (!probing) return null;
  const number = (key: string): number | undefined => {
    const raw = params.get(key);
    if (raw === null || raw.trim() === '') return undefined;
    const n = Number(raw);
    return Number.isFinite(n) ? n : undefined;
  };
  const legs = number('legs');
  const stack = number('stack');
  if (legs === undefined && stack === undefined) return null;
  return {
    ...(legs === undefined ? {} : { legs: Math.min(1, Math.max(0, legs)) }),
    ...(stack === undefined ? {} : { stack: Math.min(3, Math.max(0, Math.round(stack))) }),
    pad: params.get('pad') === '1',
  };
}

export function createBodyController(ports: BodyPorts): BodyController {
  let body: BodyState = newBody();
  let legs = 1;
  let lastAt: number | null = null;
  let fade = 1;
  let stack = 0;
  /** Any boost of the burning stack was lit on a pad: orange until the shared burn ends. */
  let padLatched = false;

  const paint = (p: Partial<BodyPaint> & { visible: boolean }): void =>
    ports.paint({ tunnel: 0, glow: 0, padTone: false, streaks: 0, ...p });

  return {
    step(prev, next) {
      const player = next.riders[0];
      if (!player) return;
      legs = player.effort.legs;
      stack = player.effort.attackTimeLeft > 0 ? player.effort.stack : 0;
      // The latch reads the place before the step: where the boost was lit, not where it carried the rider.
      if (next.events.some((e) => e.type === 'attack' && e.rider === 0))
        padLatched ||= ports.padAt(prev.riders[0]?.s ?? player.s);
      if (stack === 0) padLatched = false;
    },
    frame(nowMs, mode) {
      const gap = lastAt === null ? 0 : (nowMs - lastAt) / 1000;
      const dt = Math.min(MAX_FRAME_SECONDS, Math.max(0, gap));
      lastAt = nowMs;
      if (mode === 'off') {
        paint({ visible: false });
        return;
      }
      fade = mode === 'over' ? Math.max(0, fade - dt / FEEL.finishFadeSeconds) : 1;
      body = stepBody(
        body,
        {
          legs: ports.pin?.legs ?? legs,
          floor: ports.floor,
          burning: false,
          stack: ports.pin?.stack ?? stack,
          pad: ports.pin ? ports.pin.pad === true : padLatched,
          held: false,
        },
        dt,
      ).state;
      paint({
        visible: true,
        tunnel: body.tunnel * (ports.compact ? FEEL.phoneScale : 1) * fade,
        glow: body.glow * fade,
        padTone: body.padTone,
        streaks: ports.compact ? 0 : body.glow * fade,
      });
    },
    pause() {
      lastAt = null;
    },
    resume() {
      lastAt = null;
    },
    reset() {
      body = newBody();
      legs = 1;
      lastAt = null;
      fade = 1;
      stack = 0;
      padLatched = false;
    },
  };
}
