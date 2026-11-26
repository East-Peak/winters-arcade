import type { AudioPort } from '../audioPort';
import type { RefBubble } from '../ui/bubble';
import type { TallyEvent } from '../ui/tally';
import type { Popup, Reaction } from './raceEffects';

/** The few things a reaction can reach. Fakes in tests; the real ones in `main.ts`. */
export interface EffectPorts {
  audio: Pick<AudioPort, 'event' | 'setHurry'>;
  tracker: { track(event: TallyEvent): void };
  bubble: Pick<RefBubble, 'yell' | 'hide'>;
  clearPopups(): void;
  /**
   * How a pop-up reaches the screen. The only place presentation leaves this module: a
   * callout director takes this slot, and the effects above stay immediate.
   */
  present(popup: Popup): void;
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
        ports.bubble.yell(effect.busts);
        break;
      case 'refHide':
        ports.bubble.hide();
        break;
      case 'clearPopups':
        ports.clearPopups();
        break;
    }
  }
  for (const popup of reaction.popups) ports.present(popup);
}
