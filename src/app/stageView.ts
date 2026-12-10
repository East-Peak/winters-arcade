import type { TitleMusic } from '../audio/titleMusic';
import type { Result } from '../game/race';
import type { TouchControls } from '../input';
import type { LabelSink, PodiumEntry } from '../render/scene';
import type { RefBubble } from '../ui/bubble';
import type { Hud } from '../ui/hud';
import type { PauseButton } from '../ui/pauseButton';
import { createPodium, type Podium } from '../ui/podium';
import { podiumSlots } from '../ui/podium/model';
import type { Readouts } from '../ui/readouts';
import { pauseScreen, resultsScreen, titleScreen } from '../ui/screens';
import type { GameView } from './game';

export interface StageViewParts {
  onTutorial?(): void;
  tutorialNew?: boolean;
  trainingNew?: boolean;
  skipLesson?(): void;
  titleMusic?: TitleMusic;
  /** Where screens go: the title, the pause menu, the podium, the results. */
  screens: HTMLElement;
  hud: Pick<Hud, 'setVisible' | 'reset'>;
  readouts: Pick<Readouts, 'setVisible' | 'reset'>;
  touch: Pick<TouchControls, 'setVisible' | 'announce'>;
  pauseButton: Pick<PauseButton, 'setVisible'>;
  bubble: Pick<RefBubble, 'hide' | 'settle'>;
  /** A touch device shows thumb controls and the pause button while racing. */
  touchDevice: boolean;
  /**
   * The scene's podium, where it has one: the riders stand up on it. The page's labels follow
   * the points it reports. Absent (a test), the overlay still runs, over whatever is behind.
   */
  stage?: {
    show(entries: readonly PodiumEntry[], sink: LabelSink): void;
    frame(beside: boolean): void;
    hide(): void;
  };
  /** A new race: the HUD painter forgets what it has shown. */
  onNewRace(): void;
}

/** What each screen change does to the page: which layers show, and what is over the race. */
export function createStageView(parts: StageViewParts): GameView {
  const { screens, hud, readouts, touch, pauseButton, bubble, touchDevice } = parts;
  let podium: Podium | null = null;

  const dropPodium = (): void => {
    podium?.dispose();
    podium = null;
  };
  /** The podium is still standing in the scene (the results go up in front of it). */
  let stageUp = false;
  const hideStage = (): void => {
    stageUp = false;
    parts.stage?.hide();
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
      hideStage();
      raceChrome(false);
      thumbs(false);
      bubble.hide();
      hud.reset();
      readouts.reset();
      screens.replaceChildren(
        titleScreen({
          ...handlers,
          ...(parts.onTutorial && { onTutorial: parts.onTutorial }),
          ...(parts.tutorialNew !== undefined && { tutorialNew: parts.tutorialNew }),
          ...(parts.trainingNew !== undefined && { trainingNew: parts.trainingNew }),
          ...(parts.titleMusic && { titleMusic: parts.titleMusic }),
        }),
      );
    },
    race() {
      parts.titleMusic?.leave();
      dropPodium();
      hideStage();
      screens.replaceChildren();
      bubble.hide();
      raceChrome(true);
      hud.reset();
      readouts.reset();
      parts.onNewRace();
      thumbs(true);
      // A race start (not a resume): the one-line instruction for the thumbs.
      if (touchDevice) touch.announce();
    },
    pauseMenu(handlers) {
      // Hiding the controls lets go of every finger on them.
      thumbs(false);
      screens.replaceChildren(
        pauseScreen({
          ...handlers,
          ...(parts.skipLesson && {
            onSkipLesson: () => {
              parts.skipLesson!();
              handlers.onResume();
            },
          }),
        }),
      );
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
      const made = createPodium({
        results: table,
        onDone,
        onBeat: (beat) => parts.stage?.frame(beat >= 2),
      });
      podium = made;
      screens.replaceChildren(made.root);
      // Those who finished on the podium stand on it in the scene, in the kits they raced in.
      const entries = podiumSlots(table).flatMap(({ place, rider }) => {
        const index = race.riders.findIndex((r) => r.profile.id === rider?.id);
        return rider && index >= 0 ? [{ rider: index, place }] : [];
      });
      if (parts.stage && !made.root.classList.contains('wp-none')) {
        parts.stage.show(entries, (points) => made.moveLabels(points));
        stageUp = true;
      }
    },
    results(table, handlers, best) {
      dropPodium();
      const screen = resultsScreen(table, handlers, best);
      // Over the podium on a wide screen, the results sit to the right of it, as the prize card did.
      screen.classList.toggle('over-podium', stageUp);
      screens.replaceChildren(screen);
    },
  };
}
