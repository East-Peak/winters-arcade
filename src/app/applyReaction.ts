import type { AudioPort } from '../audioPort';
import type { RefBubble } from '../ui/bubble';
import type { TallyEvent } from '../ui/tally';
import type { Presenter } from './presenter';
import type { Reaction } from './raceEffects';

/** The few things a reaction can reach. Fakes in tests; the real ones in `main.ts`. */
export interface EffectPorts {
  audio: Pick<AudioPort, 'event' | 'setHurry'>;
  tracker: { track(event: TallyEvent): void };
  bubble: Pick<RefBubble, 'yell' | 'release'>;
  /**
   * How the words reach the screen, and the only way they are taken back. A callout director
   * takes this slot; the effects above stay immediate.
   */
  presenter: Pick<Presenter, 'present' | 'cancel'>;
  /** Play time, ms (the pause-aware clock): when a pop-up is presented. */
  now(): number;
}

/** Do what a reaction says: effects first, now; then the words. */
export function applyReaction(reaction: Reaction, ports: EffectPorts): void {
  for (const effect of reaction.effects) {
    switch (effect.kind) {
      case 'sound':
        ports.audio.event(effect.name);
        break;
      case 'music':
        ports.audio.setHurry(true);
        break;
      case 'track':
        ports.tracker.track(effect.name);
        break;
      case 'refYell':
        ports.bubble.yell(effect.busts, effect.repeat);
        break;
      case 'refRelease':
        // Let go, not gone: with a keyboard the bubble stays to be argued with (ARGUE_WINDOW_MS).
        ports.bubble.release();
        break;
      case 'clearPopups':
        ports.presenter.cancel('dq');
        break;
    }
  }
  for (const popup of reaction.popups) ports.presenter.present(popup, ports.now());
}
