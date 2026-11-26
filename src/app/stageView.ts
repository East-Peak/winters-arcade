import type { Result } from '../game/race';
import type { Race } from '../game/types';
import type { TouchControls } from '../input';
import { KITS } from '../render/palette';
import type { RefBubble } from '../ui/bubble';
import type { Hud } from '../ui/hud';
import type { PauseButton } from '../ui/pauseButton';
import { createPodium, type Podium } from '../ui/podium';
import type { Readouts } from '../ui/readouts';
import { pauseScreen, resultsScreen, titleScreen } from '../ui/screens';
import type { GameView } from './game';

export interface StageViewParts {
  /** Where screens go: the title, the pause menu, the podium, the results. */
  screens: HTMLElement;
  hud: Pick<Hud, 'setVisible' | 'clearPopups'>;
  readouts: Pick<Readouts, 'setVisible' | 'reset'>;
  touch: Pick<TouchControls, 'setVisible'>;
  pauseButton: Pick<PauseButton, 'setVisible'>;
  bubble: Pick<RefBubble, 'hide' | 'settle'>;
  /** A touch device shows thumb controls and the pause button while racing. */
  touchDevice: boolean;
  /** A new race: the HUD painter forgets what it has shown. */
  onNewRace(): void;
}

/** Kit colours by rider id, as CSS, for the figures on the podium. */
function podiumKits(of: Race): Record<string, { jersey: string; shorts: string; helmet: string }> {
  const css = (hex: number): string => `#${hex.toString(16).padStart(6, '0')}`;
  const kits: Record<string, { jersey: string; shorts: string; helmet: string }> = {};
  of.riders.forEach((rider, i) => {
    const kit = KITS[i % KITS.length];
    if (!kit) return;
    kits[rider.profile.id] = {
      jersey: css(kit.jersey),
      shorts: css(kit.shorts),
      helmet: css(kit.helmet),
    };
  });
  return kits;
}

/** What each screen change does to the page: which layers show, and what is over the race. */
export function createStageView(parts: StageViewParts): GameView {
  const { screens, hud, readouts, touch, pauseButton, bubble, touchDevice } = parts;
  let podium: Podium | null = null;

  const dropPodium = (): void => {
    podium?.dispose();
    podium = null;
  };
  const raceChrome = (on: boolean): void => {
    hud.setVisible(on);
    readouts.setVisible(on);
  };
  /** The thumb controls and the pause button are for a race that is running. */
  const thumbs = (on: boolean): void => {
    touch.setVisible(on && touchDevice);
    pauseButton.setVisible(on && touchDevice);
  };

  return {
    title(handlers) {
      dropPodium();
      raceChrome(false);
      thumbs(false);
      bubble.hide();
      hud.clearPopups();
      readouts.reset();
      screens.replaceChildren(titleScreen(handlers));
    },
    race() {
      dropPodium();
      screens.replaceChildren();
      bubble.hide();
      hud.clearPopups();
      raceChrome(true);
      readouts.reset();
      parts.onNewRace();
      thumbs(true);
    },
    pauseMenu(handlers) {
      // Hiding the controls lets go of every finger on them.
      thumbs(false);
      screens.replaceChildren(pauseScreen(handlers));
    },
    racing() {
      screens.replaceChildren();
      thumbs(true);
    },
    finished(disqualified) {
      thumbs(false);
      // Nothing left to argue about: Space does nothing now. After a disqualification the ref's
      // last line stays up to be read, without the button.
      if (disqualified) bubble.settle();
      else bubble.hide();
    },
    podium(table: readonly Result[], race, onDone) {
      raceChrome(false);
      bubble.hide();
      dropPodium();
      // The podium is instant, then the numbers.
      podium = createPodium({ results: table, kits: podiumKits(race), onDone });
      screens.replaceChildren(podium.root);
    },
    results(table, handlers) {
      dropPodium();
      screens.replaceChildren(resultsScreen(table, handlers));
    },
  };
}
