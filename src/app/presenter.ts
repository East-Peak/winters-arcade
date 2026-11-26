import type { Hud } from '../ui/hud';
import type { Popup } from './raceEffects';

/** Why everything pending is being thrown away. */
export type CancelReason = 'restart' | 'quit' | 'dq' | 'newRace';

/**
 * How the words of the race reach the player, and the only way they are taken back. A callout
 * director takes this slot: it may queue, merge or drop; the immediate effects never go
 * through it. It holds still under the pause menu like the other clocks.
 */
export interface Presenter {
  /** Show `popup`, `atMs` on the pause-aware play clock. */
  present(popup: Popup, atMs: number): void;
  /** Drop everything on screen and queued. */
  cancel(reason: CancelReason): void;
  pause(): void;
  resume(): void;
}

/** Today's presenter: every pop-up goes straight to the HUD, every cancel clears it. */
export function createHudPresenter(
  hud: Pick<Hud, 'popup' | 'clearPopups' | 'pause' | 'resume'>,
): Presenter {
  return {
    present: (popup) => hud.popup(popup.text, popup.tone),
    cancel: () => hud.clearPopups(),
    pause: () => hud.pause(),
    resume: () => hud.resume(),
  };
}
