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
import type { AudioPort } from '../audioPort';
import {
  FEEL,
  heartBpm,
  heartLoudness,
  newBody,
  stepBody,
  swellEnvelope,
  tempoScale,
  type BodyState,
} from './bodyFeel';
import { createEmptyPush, type EmptySound } from '../ui/emptyPush';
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
  /** The heartbeat's red swell: an opacity, 0..swellMax. */
  readonly swell: number;
  /** The cold gray-blue swell of a press at empty: an opacity, 0..swellMax. */
  readonly cold: number;
  /** Reduced motion's stand-in for the cold swell: 1 while a still outline shows on the Legs bar, else 0. */
  readonly legsCue: number;
}

/** Dev aid: the display's Legs and boosts held where a check or a screenshot needs them. */
export interface BodyPin {
  readonly legs?: number;
  readonly stack?: number;
  readonly pad?: boolean;
  /** Burning Legs down (pushing on), so the heart beats. */
  readonly burn?: boolean;
}

export interface BodyPorts {
  paint(paint: BodyPaint): void;
  /** Legs at or under which the rider cannot push (`TUNING.effort.pushFloor`). */
  floor: number;
  /** A phone: a lighter layer. */
  compact: boolean;
  /** Is this place on a launch pad? (Where a boost was lit decides the glow's color.) */
  padAt(s: number): boolean;
  /** The heart's sound. Left out when there is none: the picture beats on regardless. */
  audio?: Pick<AudioPort, 'heartbeat' | 'hush' | 'event'> | undefined;
  /**
   * Does the player ask for less motion? Read every frame, so a change in play takes effect on
   * the next one (the stylesheet's own rule only covers the animations it names).
   */
  reducedMotion?: () => boolean;
  /** The game is held (pause) or let go: the layer's own CSS animation must follow. */
  hold?: (held: boolean) => void;
  /** The sound for a fresh press at empty (`?empty=` can change it). */
  emptySound?: EmptySound;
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

/**
 * `?probe&nobody`: leave out the whole body path (no layer on the page, no controller update, no
 * paint, no hook in the race step). For the cost check only: "off" must remove the work, not
 * just hide its result. Never without `?probe`.
 */
export function bodyDisabled(params: URLSearchParams, probing: boolean): boolean {
  return probing && params.has('nobody');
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
    burn: params.get('burn') === '1',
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
  let pushing = false;
  let held = false;
  const emptyPush = createEmptyPush();
  let wasPushHeld = false;
  /** Legs touched the floor on some step since the last frame (see `BodyInput.emptyEntered`). */
  let emptyLatched = false;
  /** The race clock at the last step: the empty answer's quiet second is counted on it. */
  let raceTime = 0;
  /** A press at empty happened since the last frame: its cold swell begins on the next one. */
  let coldPending = false;
  let coldAt: number | null = null;

  /** One booked beat: when it is due (presentation ms), its period (s) and its strength. */
  interface Beat {
    readonly at: number;
    readonly period: number;
    readonly gain: number;
  }
  /** The next beat's due time on the beat grid; null while the heart is still. */
  let nextAt: number | null = null;
  /** Booked with the audio clock, its swell not yet begun. */
  let queued: Beat | null = null;
  /** The beat whose swell is showing. */
  let shown: Beat | null = null;
  /** Something is booked on the audio side that a hush would cancel. */
  let booked = false;

  /** Silence and forget every beat: booked sounds are cancelled, the swell goes at once. */
  const hush = (): void => {
    if (booked) ports.audio?.hush();
    booked = false;
    nextAt = null;
    queued = null;
    shown = null;
  };

  /** The heart's timeline on presentation time: book the sound ahead, begin the swell on the beat. */
  const beat = (nowMs: number, drive: number, legs: number): void => {
    if (drive < FEEL.silentBelow) {
      nextAt = null;
      return;
    }
    const period = 60 / (heartBpm(legs) * tempoScale(drive));
    nextAt ??= nowMs;
    if (!queued && nextAt - nowMs <= FEEL.heartLookaheadSeconds * 1000) {
      const late = nowMs - nextAt;
      if (late > FEEL.heartStaleSeconds * 1000) {
        // A stall: the beats it missed are dropped, never replayed. Back onto the grid, in the future.
        nextAt += Math.ceil(late / (period * 1000)) * period * 1000;
      } else {
        const at = Math.max(nextAt, nowMs);
        const loud = drive * heartLoudness(legs);
        ports.audio?.heartbeat((at - nowMs) / 1000, loud * FEEL.heartGain, period);
        booked = true;
        queued = { at, period, gain: loud };
        nextAt += period * 1000;
      }
    }
  };

  const paint = (p: Partial<BodyPaint> & { visible: boolean }): void =>
    ports.paint({
      tunnel: 0,
      glow: 0,
      padTone: false,
      streaks: 0,
      swell: 0,
      cold: 0,
      legsCue: 0,
      ...p,
    });

  return {
    step(prev, next, pushHeld) {
      const player = next.riders[0];
      if (!player) return;
      // A fresh press at empty: the input's press edge, never the `pushing` state.
      const me = prev.riders[0] ?? player;
      const pressed = pushHeld && !wasPushHeld;
      wasPushHeld = pushHeld;
      if (
        emptyPush.step(
          {
            pressed,
            // "Out" is the dregs, not only the floor: see `FEEL.emptyPressBelow`.
            canPush: me.effort.legs > Math.max(ports.floor, FEEL.emptyPressBelow),
            held: me.penalty.holdTimeLeft > 0,
            racing: next.phase === 'racing',
          },
          next.time,
        )
      ) {
        ports.audio?.event(ports.emptySound ?? FEEL.emptySound);
        // The cue is cancellable like the heart: a pause, a restart or the finish hushes it.
        booked = true;
        coldPending = true;
      }
      raceTime = next.time;
      legs = player.effort.legs;
      if (legs <= ports.floor) emptyLatched = true;
      pushing = player.pushing;
      held = player.penalty.holdTimeLeft > 0;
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
      const reduced = ports.reducedMotion?.() ?? false;
      if (coldPending) {
        // The cold cue always shows; while it does it has priority over the heart's red swell
        // (which is held at zero below), so the two are never on screen together.
        coldAt = nowMs;
        coldPending = false;
      }
      if (mode !== 'racing') coldAt = null;
      if (mode === 'off') {
        hush();
        paint({ visible: false });
        return;
      }
      fade = mode === 'over' ? Math.max(0, fade - dt / FEEL.finishFadeSeconds) : 1;
      const stepped = stepBody(
        body,
        {
          legs: ports.pin?.legs ?? legs,
          floor: ports.floor,
          burning: (pushing || stack > 0 || ports.pin?.burn === true) && mode === 'racing',
          stack: ports.pin?.stack ?? stack,
          pad: ports.pin ? ports.pin.pad === true : padLatched,
          // The ref has the rider, or the race is over: the heart hushes at once.
          held: held || mode === 'over',
          emptyEntered: ports.pin?.legs === undefined && emptyLatched,
        },
        dt,
      );
      body = stepped.state;
      emptyLatched = false;
      // Push held all the way down: the snap gets the same sound a fresh press at empty would.
      if (
        stepped.snapped &&
        wasPushHeld &&
        mode === 'racing' &&
        !held &&
        ports.pin?.legs === undefined
      ) {
        ports.audio?.event(ports.emptySound ?? FEEL.emptySound);
        booked = true;
        emptyPush.answered(raceTime);
      }
      if (held || mode === 'over') hush();
      else beat(nowMs, body.drive, ports.pin?.legs ?? legs);
      if (queued && queued.at <= nowMs) {
        shown = queued;
        queued = null;
      }
      const coldActive = coldAt !== null && nowMs - coldAt < FEEL.coldSeconds * 1000;
      const swell =
        shown && !reduced && !coldActive
          ? swellEnvelope((nowMs - shown.at) / 1000, shown.period) * shown.gain * FEEL.swellMax
          : 0;
      paint({
        visible: true,
        // No snap under reduced motion: the steady tunnel, eased, is all there is.
        tunnel: (reduced ? body.level : body.tunnel) * (ports.compact ? FEEL.phoneScale : 1) * fade,
        glow: body.glow * fade,
        padTone: body.padTone,
        streaks: ports.compact || reduced ? 0 : body.glow * fade,
        swell: swell * fade,
        cold:
          coldAt === null || reduced
            ? 0
            : swellEnvelope((nowMs - coldAt) / 1000, FEEL.coldSeconds / 0.9) * FEEL.swellMax * fade,
        legsCue: coldAt !== null && reduced && nowMs - coldAt < FEEL.coldSeconds * 1000 ? 1 : 0,
      });
    },
    pause() {
      ports.hold?.(true);
      hush();
      coldAt = null;
      lastAt = null;
    },
    resume() {
      ports.hold?.(false);
      lastAt = null;
    },
    reset() {
      body = newBody();
      legs = 1;
      lastAt = null;
      fade = 1;
      stack = 0;
      padLatched = false;
      pushing = false;
      held = false;
      wasPushHeld = false;
      emptyLatched = false;
      ports.hold?.(false);
      coldPending = false;
      coldAt = null;
      emptyPush.reset();
      hush();
    },
  };
}
