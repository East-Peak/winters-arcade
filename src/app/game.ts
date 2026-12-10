import { createTitleSound } from '../audio/titleSound';
/**
 * The game's flow: which screen it is on, what each arrival sets going, and what one step
 * of the race does. No DOM and no browser clock in here. The things it reaches (the view,
 * the sound, the tally, the timers) come in through `GameDeps`, so a test runs a whole
 * game, pauses and all, on fakes.
 */
import type { TuneId } from '../audio/tune';
import type { AudioPort } from '../audioPort';
import type { Result } from '../game/race';
import type { Control, Race } from '../game/types';
import { CALM, windLine, type Wind } from '../sim';
import { NO_WILD, type Wild } from '../track/wild';
import type { CourseId } from '../track/course';
import type { Bests, BestTime } from '../ui/courseMemory';
import type { CourseChoice } from '../ui/screens';
import type { RefBubble } from '../ui/bubble';
import { COPY } from '../ui/copy';
import type { PauseHandlers, ScreenHandlers } from '../ui/screens';
import { applyReaction, type EffectPorts } from './applyReaction';
import type { Presenter } from './presenter';
import type { RaceReactions, Reaction } from './raceEffects';
import { isLegal, nextScreen, type ScreenEvent, type ScreenState } from './screenFlow';

/** The title's world follows the highlight once it has rested this long, ms. */
export const PREVIEW_REST_MS = 350;

/** The results appear this long after the line (or the third whistle). */
export const RESULTS_DELAY_MS = 900;
/** A disqualification lingers longer, so the ref's last line can be read. */
export const DQ_DELAY_MS = 2600;

/** Everything that changes on the page when the game changes screen. */
export interface GameView {
  /** The title screen, with no race chrome (HUD, radar, thumb controls). */
  title(handlers: ScreenHandlers): void;
  /** A new race: screens away, race chrome on, the ref and old pop-ups gone. */
  race(): void;
  /** The pause menu over the race, which stays on screen under it. */
  pauseMenu(handlers: PauseHandlers): void;
  /** Back from the menu. */
  racing(): void;
  /** The player's race is over; the ref's last line stays up after a disqualification. */
  finished(disqualified: boolean): void;
  podium(table: readonly Result[], race: Race, onDone: () => void): void;
  /** `best` is the player's best time on this course, when they finished. */
  results(table: readonly Result[], handlers: ScreenHandlers, best: BestTime | null): void;
}

/** Something with a clock of its own that must stand still under the pause menu. */
export interface Pausable {
  pause(): void;
  resume(): void;
}

export interface GameDeps extends Omit<EffectPorts, 'bubble' | 'audio' | 'presenter'> {
  /** Where the words go, and how they are all taken back. Also on `pausables`, so it holds still. */
  presenter: Presenter;
  /** A touch device: the title's how-to shows thumb controls. */
  touch: boolean;
  /** Every course on offer, in the order the title shows them. */
  courses: readonly CourseChoice[];
  /** Explicit URL inspection settings, never offered by the title. */
  inspection?: CourseChoice;
  /** The course picked first (the one remembered, or the default). */
  initialCourse: CourseId;
  /** The number of laps picked first (the one remembered); one when absent. */
  initialLaps?: number;
  /** Told when the player picks a number of laps on the title (to remember it). */
  onLaps?(laps: number): void;
  /**
   * Make the world that course's, over that many laps: the track, the readouts, the scene and
   * everything else bound to it. Called before a race begins on a different course or over a
   * different number of laps; `newRace` and `advance` then ride the new one.
   */
  activate(course: CourseId, laps: number): void;
  /** Best times, one per course and number of laps. */
  bests: Pick<Bests, 'record'>;
  /** A race in `wind` (the one drawn for this visit to the title). */
  newRace(wind: Wind, wild: Wild, seed: number): Race;
  /**
   * A new race seed, drawn when the title screen opens. The wind of a course comes from it
   * (`windFor`); Restart and Replay keep it, going back to the title draws another.
   */
  drawSeed?(): number;
  /** The wind a course has for a seed: its own random stream, nothing else moves. */
  windFor?(course: CourseId, seed: number): Wind;
  /** The wild cards a course has for a seed: each its own random stream, nothing else moves. */
  wildFor?(course: CourseId, seed: number): Wild;
  advance(race: Race, control: Control): Race;
  /** The demo rider behind the title screen. */
  autopilot(race: Race): Control;
  finalTable(race: Race): readonly Result[];
  reactions: RaceReactions;
  audio: AudioPort;
  bubble: Pick<RefBubble, 'canArgue' | 'argue' | 'yell' | 'release'>;
  /** The start gesture, or a pause, is consumed: held keys and fingers are dropped. */
  input: { flush(): void };
  /**
   * The player's body layer (display only): told each racing step with the race before and
   * after it and whether push is held, and told when a new race begins.
   */
  body?: {
    step(before: Race, after: Race, pushHeld: boolean): void;
    reset(): void;
  };
  /** Open the feedback form; the title, the pause menu and the results show a button for it when given. */
  onFeedback?(): void;
  /** Release an optional training session before creating the title demo. */
  onQuit?(): void;
  /** The frame loop, the HUD, the clocks. */
  pausables: readonly Pausable[];
  view: GameView;
  /** A one-shot timer; returns its cancel. */
  after(fn: () => void, ms: number): () => void;
  toggleSound(): void;
  /** Told whenever the sound changes, by any route. */
  onSoundChange(listener: () => void): () => void;
  /** The pause menu's Music item: the player's own choice, remembered between visits. */
  music: {
    off(): boolean;
    /** The pause menu's words for the choice as it stands. */
    label(): string;
    /** Step to the next choice, from a course whose own tune is `own`. */
    cycle(own: TuneId): void;
    /** The tune to play on a course whose own tune is `own`. */
    tuneFor(own: TuneId): TuneId;
    onChange(listener: () => void): () => void;
  };
  /** The tune a course plays unless the player picks another. Absent: tune a. */
  tuneOf?(course: CourseId): TuneId;
}

export interface Game {
  readonly screen: ScreenState;
  /** The course picked: the one being raced, or last raced, or about to be on the title. */
  readonly course: CourseId;
  /** How many laps the race on it is: the laps picked, where the course offers them, else one. */
  readonly laps: number;
  /** The race now, and the step before it: frames are drawn between the two. */
  readonly race: Race;
  readonly shown: Race;
  /** The wind of the course picked, for this seed. */
  readonly wind: Wind;
  /** The seed this race's wind and wild cards were drawn from. */
  readonly seed: number;
  showTitle(): void;
  quit(): void;
  /** Start (or restart from the results) a race, on `course` or the one already picked. */
  start(course?: CourseId): void;
  /** One fixed simulation step. */
  step(control: Control): void;
  pause(): void;
  /** The page was hidden or the window lost focus: the same pause, from the browser. */
  autoPause(): void;
  togglePause(): void;
  resume(): void;
  /** Sound may only begin inside a tap or key press; every one while racing tries again. */
  wakeAudio(): void;
  /** Dev aid: ride the demo bunch forward to `s` metres. */
  seek(s: number): void;
  /** Inspection-only snapshot replacement, with no frame of interpolation from the old state. */
  inspectRace(setup: (race: Race) => Race): void;
}

export function createGame(deps: GameDeps): Game {
  const { audio, view, reactions } = deps;
  let screen: ScreenState = 'title';
  let course: CourseId = deps.initialCourse;
  let highlightedCourse = course;
  /** The laps picked on the title, and the laps a course is raced over given that pick. */
  let pickedLaps: number | null = deps.initialLaps ?? null;
  /** Until the player picks, a course is raced over its own default number of laps (one unless it says). */
  const lapsOn = (id: CourseId): number => {
    const choice =
      deps.courses.find((c) => c.id === id) ??
      (deps.inspection?.id === id ? deps.inspection : undefined);
    if (choice?.shape === 'point-to-point') return 1;
    const want = pickedLaps ?? choice?.defaultLaps ?? 1;
    return choice?.laps?.includes(want) ? want : 1;
  };
  /** The laps of the world as it is built now. */
  let laps = lapsOn(course);
  let seed = deps.drawSeed?.() ?? 0;
  /** The wind this seed gives a course. */
  const windOf = (id: CourseId): Wind => deps.windFor?.(id, seed) ?? CALM;
  /** The wild cards this seed gives a course: drawn with the wind, kept on Restart and Replay. */
  const wildOf = (id: CourseId): Wild => deps.wildFor?.(id, seed) ?? NO_WILD;
  let race = deps.newRace(windOf(course), wildOf(course), seed);
  let shown = race;
  let runs = 0;
  let audioReady = false;
  let cancelDelay: (() => void) | null = null;
  let cancelPreview: (() => void) | null = null;

  /** Take `event` if this screen has a use for it. */
  const move = (event: ScreenEvent): boolean => {
    if (!isLegal(screen, event)) return false;
    if (screen === 'title') titleSound.cancel();
    screen = nextScreen(screen, event);
    return true;
  };

  const titleSound = createTitleSound(audio);
  const handlers: ScreenHandlers = {
    onUiSound: titleSound,
    onChangeRace: () => quit(true),
    courses: deps.courses,
    selected: () => course,
    laps: () =>
      deps.courses.find((c) => c.id === highlightedCourse)?.shape === 'point-to-point'
        ? 1
        : (pickedLaps ?? deps.courses.find((c) => c.id === course)?.defaultLaps ?? 1),
    lapsChosen: () => pickedLaps !== null,
    onLaps: (picked) => {
      if (deps.courses.find((c) => c.id === highlightedCourse)?.shape === 'point-to-point') return;
      pickedLaps = picked;
      deps.onLaps?.(picked);
    },
    touch: deps.touch,
    onStart: (picked) => game.start(picked),
    onReplay: () => game.start(),
    onRegister: () => deps.tracker.track('register'),
    ...(deps.onFeedback && { onFeedback: deps.onFeedback }),
    windLine: (id) => windLine(windOf(id)),
    onHighlight: (id) => {
      highlightedCourse = id;
      previewCourse(id);
    },
  };
  const pauseHandlers: PauseHandlers = {
    onResume: () => game.resume(),
    onRestart: restart,
    onQuit: () => quit(),
    ...(deps.onFeedback && { onFeedback: deps.onFeedback }),
    sound: {
      label: () => (audio.muted ? COPY.soundOff : COPY.soundOn),
      off: () => audio.muted,
      toggle: deps.toggleSound,
      subscribe: deps.onSoundChange,
    },
    music: {
      label: () => deps.music.label(),
      off: deps.music.off,
      toggle: () => deps.music.cycle(ownTune()),
      subscribe: deps.music.onChange,
    },
  };
  const effects: EffectPorts = { ...deps };
  /** The tune of the course on offer, and the tune that plays on it: the player's pick, or its own. */
  const ownTune = (): TuneId => deps.tuneOf?.(course) ?? 'a';
  const tuneNow = (): TuneId => deps.music.tuneFor(ownTune());
  // A change in the pause menu reaches the engine at once and plays from the next start (Restart, or a new race).
  deps.music.onChange(() => audio.setTune(tuneNow()));

  /**
   * Everything still pending from the last race: the results timer, the music. Done before the
   * pause is released, so the audio engine never wakes a loop only to stop it.
   */
  function cancelPending(): void {
    cancelDelay?.();
    cancelDelay = null;
    audio.stopMusic();
    audioReady = false;
  }

  /**
   * The world behind the title is the course the highlight rests on: a highlight that has stood
   * this long brings the world to it, so moving through a list builds none on the way.
   */
  function previewCourse(id: CourseId): void {
    cancelPreview?.();
    cancelPreview = null;
    if (screen !== 'title' || (id === course && lapsOn(id) === laps)) return;
    cancelPreview = deps.after(() => {
      cancelPreview = null;
      const wanted = lapsOn(id);
      if (screen !== 'title' || (id === course && wanted === laps)) return;
      course = id;
      laps = wanted;
      deps.activate(id, wanted);
      // The demo rider behind the title is on the new road.
      race = deps.newRace(windOf(course), wildOf(course), seed);
      shown = race;
    }, PREVIEW_REST_MS);
  }

  /** The pause menu is going away, whichever way: clocks and sound go again, held input is dropped. */
  function release(): void {
    for (const part of deps.pausables) part.resume();
    audio.setPaused(false);
    deps.input.flush();
  }

  /** A race begins (the caller has cancelled what was pending): the first, a replay, or a restart. */
  function begin(reason: 'newRace' | 'restart'): void {
    deps.presenter.cancel(reason);
    deps.tracker.track(runs === 0 ? 'start' : 'replay');
    runs += 1;
    race = deps.newRace(windOf(course), wildOf(course), seed);
    shown = race;
    // The start gesture is consumed: a Space start must not also fire the first boost.
    deps.input.flush();
    reactions.reset();
    deps.body?.reset();
    view.race();
    audio.setTune(tuneNow());
    game.wakeAudio();
  }

  function restart(): void {
    if (!move('restart')) return;
    cancelPending();
    release();
    begin('restart');
  }

  function quit(picker = false): void {
    if (!move(picker ? 'changeRace' : 'quit')) return;
    cancelPending();
    deps.presenter.cancel('quit');
    deps.onQuit?.();
    release();
    // Back at the title: a new day, a new wind.
    seed = deps.drawSeed?.() ?? seed;
    race = deps.newRace(windOf(course), wildOf(course), seed);
    shown = race;
    highlightedCourse = course;
    view.title({ ...handlers, titleEntry: picker ? 'picker' : 'menu' });
  }

  /** The player's time on this course goes in the book; null if they did not finish. */
  function bestTime(table: readonly Result[]): BestTime | null {
    const seconds = table.find((r) => r.isPlayer)?.totalTime;
    if (seconds === null || seconds === undefined) return null;
    const { best, isNew } = deps.bests.record(course, seconds, laps);
    return { seconds: best, isNew };
  }

  function endRace(): void {
    const disqualified = race.phase === 'disqualified';
    move(disqualified ? 'disqualified' : 'finished');
    view.finished(disqualified);
    deps.tracker.track(disqualified ? 'disqualified' : 'finish');
    const final = race;
    cancelDelay = deps.after(
      () => {
        cancelDelay = null;
        if (!move('delayElapsed')) return;
        const table = deps.finalTable(final);
        // The podium is instant, then the numbers. A rider who didn't finish gets no
        // ceremony: the podium calls straight through to the results.
        view.podium(table, final, () => {
          if (move('podiumDone')) view.results(table, handlers, bestTime(table));
        });
      },
      disqualified ? DQ_DELAY_MS : RESULTS_DELAY_MS,
    );
  }

  const game: Game = {
    get screen() {
      return screen;
    },
    get course() {
      return course;
    },
    get laps() {
      return laps;
    },
    get race() {
      return race;
    },
    get shown() {
      return shown;
    },
    get wind() {
      return windOf(course);
    },
    get seed() {
      return seed;
    },

    quit() {
      if (screen === 'racing') game.pause();
      quit();
    },

    showTitle() {
      highlightedCourse = course;
      view.title(handlers);
    },

    start(picked = course) {
      if (!move('start')) return;
      cancelPreview?.();
      cancelPreview = null;
      cancelPending();
      // A different course, or the same over other laps, is a different world: it is all rebuilt
      // before the race is made.
      const wanted = lapsOn(picked);
      if (picked !== course || wanted !== laps) {
        course = picked;
        laps = wanted;
        deps.activate(picked, wanted);
      }
      begin('newRace');
    },

    step(control) {
      shown = race;
      if (screen === 'racing') {
        let action = control.action;
        // While the ref's bubble can be argued with, the button argues instead (once).
        if (action && deps.bubble.canArgue && deps.bubble.argue()) {
          audio.event('uiTap');
          action = false;
        }
        applyReaction(reactions.coachPress(race, action), effects);
        const before = race;
        race = deps.advance(race, {
          steer: control.steer,
          action,
          ease: control.ease === true,
          push: control.push === true,
        });
        deps.body?.step(before, race, control.push === true);
        // A disqualification takes every banner down, and holds for the rest of the step: what
        // follows it still sounds and counts, but puts nothing up on the DQ screen.
        let disqualified = false;
        const react = (reaction: Reaction): void => {
          applyReaction(disqualified ? { ...reaction, popups: [] } : reaction, effects);
          disqualified ||= reaction.effects.some((e) => e.kind === 'clearPopups');
        };
        for (const event of race.events) react(reactions.react(event, race));
        react(reactions.coach(race));
        if (race.phase !== 'racing') endRace();
      } else if (screen === 'title') {
        race = deps.advance(race, deps.autopilot(race));
        if (race.phase !== 'racing') race = deps.newRace(windOf(course), wildOf(course), seed);
      }
    },

    pause() {
      if (!move('pause')) return;
      // Freeze the picture where it is, not a step behind.
      shown = race;
      audio.setPaused(true);
      for (const part of deps.pausables) part.pause();
      view.pauseMenu(pauseHandlers);
    },
    autoPause() {
      game.pause();
    },
    togglePause() {
      if (screen === 'racing') game.pause();
      else if (screen === 'paused') game.resume();
    },
    resume() {
      if (!move('resume')) return;
      release();
      view.racing();
      game.wakeAudio();
    },

    wakeAudio() {
      if (audioReady || screen !== 'racing') return;
      void audio.start().then((ok) => {
        if (!ok || audioReady || screen !== 'racing') return;
        audioReady = true;
        audio.startMusic();
      });
    },

    inspectRace(setup) {
      race = setup(race);
      shown = race;
    },

    seek(s) {
      while (s > 0 && race.phase === 'racing' && (race.riders[0]?.s ?? Infinity) < s) {
        race = deps.advance(race, deps.autopilot(race));
      }
    },
  };
  return game;
}
