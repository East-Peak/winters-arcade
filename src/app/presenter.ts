import { cssColor, KITS } from '../render/palette';
import type { Hud, BannerSpec } from '../ui/hud';
import type { Timers } from '../ui/timers';
import { advance, idle, nextDue, offer, type DirectorState, type Step } from './director';
import type { Popup } from './raceEffects';

/** Why everything pending is being thrown away. */
export type CancelReason = 'restart' | 'quit' | 'dq' | 'newRace';

/**
 * How the words of the race reach the player, and the only way they are taken back. The
 * immediate effects (sound, music, tally, the ref) never go through it. It holds still under
 * the pause menu like the other clocks.
 */
export interface Presenter {
  /** Offer `popup`, `atMs` on the pause-aware play clock. */
  present(popup: Popup, atMs: number): void;
  /** Drop everything on screen and queued. */
  cancel(reason: CancelReason): void;
  pause(): void;
  resume(): void;
}

/** What the director paints on: the HUD renders what it is told and keeps no clock for it. */
export type BannerView = Pick<Hud, 'show' | 'hide' | 'clear' | 'pause' | 'resume'>;

export interface PresenterDeps {
  view: BannerView;
  /** Play time, ms: the pause-aware clock. */
  now(): number;
  /** Pausable, like the clock; the director's wake-ups run on it. */
  timers: Pick<Timers, 'after' | 'pause' | 'resume'>;
  /** A rider's colour as CSS, for the toast that is about them. */
  accent(rider: number): string | undefined;
  /** Is there room for a toast under a BIG? On a short screen there is not, and a toast waits. */
  toastsBesideBig?(): boolean;
  /** A voice line, handed over on the same beat as its banner. Nothing plays one yet. */
  voice?(line: string): void;
}

/** A rider's jersey as CSS: index 0 is the player. `kits` is the field's, when it is not the six. */
export function kitAccent(
  rider: number,
  kits: readonly { readonly jersey: number }[] = KITS,
): string | undefined {
  const kit = kits[rider % kits.length];
  return kit && cssColor(kit.jersey);
}

/**
 * The callout director in front of the HUD: pop-ups go in, `director.ts` decides what is up
 * and when, and this carries it out. Everything that lands in one instant is weighed together,
 * because the director starts its work on a timer of 0 ms, not inside `present`.
 */
export function createPresenter(deps: PresenterDeps): Presenter {
  const { view, timers } = deps;
  let state: DirectorState = idle;
  let cancelWake: (() => void) | null = null;

  const spec = ({ id, popup, size }: Step['show'][number]): BannerSpec => {
    const accent =
      size === 'toast' && popup.rider !== undefined ? deps.accent(popup.rider) : undefined;
    return {
      id,
      text: popup.text,
      size,
      ...(popup.tone ? { tone: popup.tone } : {}),
      ...(accent ? { accent } : {}),
    };
  };
  const apply = (step: Step): void => {
    state = step.state;
    for (const id of step.hide) view.hide(id);
    for (const shown of step.show) {
      view.show(spec(shown));
      if (shown.popup.voice) deps.voice?.(shown.popup.voice);
    }
  };
  /** Wake at `delay` ms from now. */
  const wake = (delay: number): void => {
    cancelWake?.();
    cancelWake = timers.after(() => {
      cancelWake = null;
      apply(advance(state, deps.now(), deps.toastsBesideBig?.() ?? true));
      const now = deps.now();
      const due = nextDue(state, now);
      if (due !== null) wake(Math.max(0, due - now));
    }, delay);
  };

  return {
    present(popup, atMs) {
      apply(offer(state, popup, atMs));
      wake(0);
    },
    cancel() {
      cancelWake?.();
      cancelWake = null;
      state = idle;
      view.clear();
    },
    pause() {
      timers.pause();
      view.pause();
    },
    resume() {
      timers.resume();
      view.resume();
    },
  };
}
