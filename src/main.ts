import { deferredView, afterPaint } from './app/deferredView';
import { startupMark } from './app/startupTiming';
import { bestsSuffix as raceBestsSuffix } from './ui/courseMemory';
import { parseEffortMode, effortSuffix } from './game/sitIn';
import { teachingRoadPoint } from './render/spotlight';
import { centerLine } from './tutorial/centerLine';
import { parseLook, setupLookRace, lookReady, lookCost, lookFrame } from './app/look';
import { tutorialLaunch, graduationTransition } from './tutorial/launch';
import { createProgress, tutorialEntry, tutorialResumeSearch } from './tutorial/progress';
import { tutorialDiscovery } from './tutorial/discovery';
import { currentRacer, dressRacer, inspectRacer } from './render/playerAppearance';
import { megaFieldSize, fieldBlurb } from './game/megaPack';
import {
  inspectableCourseIds,
  loadReleasedCourses,
  resolveInspectionCourse,
  inspectionLaps,
} from './app/inspectionCourse';
import { refDisplay } from './app/refDisplay';
import { gambleVelocity } from './game/refGamble';
import { parseCooperation } from './game/cooperation';
import { createTitleMusic } from './audio/titleMusic';
import { listenForGlobalShortcuts } from './ui/globalShortcuts';
import { appearanceForField } from './render/riderAppearance';
import './ui/style.css';
import { createAudioEngine } from './audio';
import { askedTune, parseTune } from './audio/tune';
import { SILENT, type AudioPort } from './audioPort';
import { autopilot, putInFront } from './app/autopilot';
import {
  bodyDisabled,
  bodyModeFor,
  createBodyController,
  parseBodyPin,
} from './app/bodyController';
import { FEEL } from './app/bodyFeel';
import { BANNER_FONT, waitForBannerFont } from './app/fonts';
import { createFrameLoop } from './app/frameLoop';
import { installFlybyTitle } from './app/flybyTitle';
import { createGame } from './app/game';
import { watchPageLeave } from './app/pageEvents';
import { createPresenter, kitAccent } from './app/presenter';
import { type Popup } from './app/raceEffects';
import { raceMode } from './app/screenFlow';
import { parseLeaderFree } from './game/leaderFree';
import { createWorlds } from './app/worlds';
import { GAME } from './game/config';
import { bestsKey, fieldPlan } from './game/field';
import { frameView } from './game/frame';
import { probeState } from './game/probe';
import { raceFacts } from './app/raceFacts';
import { createErrorLog } from './feedback/errorLog';
import { feedbackOpen, openFeedback } from './feedback/open';
import type { SnapshotSource } from './feedback/snapshot';
import { parseRefRule } from './game/refGamble';
import { createRace, results, stepRace } from './game/race';
import { rosterFor } from './game/roster';
import {
  combineInputs,
  createKeyboardInput,
  createTouchControls,
  isTouchDevice,
  listenForArgueKey,
} from './input';
import { createLookBackKey } from './input/lookBackKey';
import { kitsFor } from './render/kits';
import { cssColor } from './render/palette';
import {
  parseCamera,
  parseFlyby,
  parseMotoChase,
  placeMotoAhead,
  parseLod,
  parseResolution,
  parseRiderModel,
  parseStyle,
} from './render/look';
import { parsePhonePixels, parsePicture } from './render/picture';
import { lookBackWanted, stepLookBack } from './render/lookBack';
import { GameScene } from './render/scene';
import { pickWind, TUNING, type Wind } from './sim';
import { drawWild, MUSETTES, type Musette, type Wild } from './track/wild';
import {
  COURSE_IDS,
  courseDefinition,
  courseTune,
  featuredCourse,
  lapChoices,
  PICKER_ORDER,
  pickerEvent,
  type CourseId,
} from './track';
import type { CourseLabels } from './track/course';
import { createBodyLayer } from './ui/bodyLayer';
import { parseEmptySound } from './ui/emptyPush';
import { createRefBubble } from './ui/bubble';
import { createBests, createCoursePick, createLapsPick } from './ui/courseMemory';
import { createFlyMode } from './ui/flyMode';
import { createHud } from './ui/hud';
import { createMuteButton } from './ui/muteButton';
import { createMusicChoice } from './ui/musicChoice';
import { createMusicPick } from './ui/musicPick';
import { createOffChoice } from './ui/offChoice';
import { createPauseButton } from './ui/pauseButton';
import { trackKeys } from './ui/pressGate';
import { createPauseClock, createTimers } from './ui/timers';
import { browserStore, createTracker } from './ui/tally';

startupMark('main-module-start');

function must<T extends Element>(selector: string): T {
  const node = document.querySelector<T>(selector);
  if (!node) throw new Error(`missing ${selector}`);
  return node;
}

/** The game's own last few errors, for a feedback report. Listening starts before anything else can fail. */
const errorLog = createErrorLog();
errorLog.attach(window);
const params = new URLSearchParams(location.search);
/**
 * Check and screenshot aids (?play, ?s=, ?freeze, ?silent, ?course=) work in development and, in
 * a built page, only alongside ?probe — so a shared link can never skip the title
 * screen with its Register link and its "arcade interpretation" label.
 */
const DEV_AIDS = import.meta.env.DEV || params.has('probe');
const look = parseLook(params, DEV_AIDS);
const lookWindow = window as unknown as {
  __look?: boolean;
  __lookError?: string;
  __lookFrame?: { calls: number; triangles: number; ms: number; sequence: number };
};
if (look) {
  lookWindow.__look = false;
  inspectRacer();
}
const store = (key: string) =>
  look ? { read: () => null, write: () => undefined } : browserStore(key);
const trainingProgress = createProgress(store('winters-arcade.tutorial.v1'));
const trainingEntry = tutorialEntry(params, trainingProgress.get());
const trainingMode = tutorialLaunch(trainingEntry);
const tutorial = trainingEntry === null ? null : await import('./tutorial/runtime');
const training =
  trainingEntry === null ? null : tutorial!.createSession(trainingEntry, trainingProgress);
let trainingActive = training !== null;
const stage = must<HTMLElement>('#stage');
/**
 * The field: twelve riders, or `?field=6` or `?field=20` (any build). The riders, their kits, the
 * race panel and the results all follow it; balance has not been run on any size but the six.
 */
const fieldDevice = () => ({ touch: isTouchDevice(window), width: window.innerWidth });
const capacity = trainingMode?.field ?? megaFieldSize(params, 'cats-hill-classic', fieldDevice());
// Recheck before a new race; never remove riders from a race already underway.
// A page loaded on a phone reserves only twelve actors. Reload to opt into desktop capacity.
const fieldSize = (course: string): number =>
  Math.min(capacity, megaFieldSize(params, course, fieldDevice()));
const planFor = (course: string) => {
  const size = fieldSize(course);
  return fieldPlan(size, size > 20 ? { megaPack: true } : undefined);
};
const field = fieldPlan(capacity, capacity > 20 ? { megaPack: true } : undefined);
const riderLooks = appearanceForField(fieldPlan(20).map((r) => r.id));
const effortMode = parseEffortMode(params);
const cooperation = parseCooperation(params);
const leaderFree = cooperation || parseLeaderFree(params);
const kits = trainingMode?.paced
  ? tutorial!.trainingKits(kitsFor(field), dressRacer(currentRacer(), 'early-birds').kit)
  : kitsFor(field);
/**
 * `?fly` (or `?fly=2340` to start at that lap distance): a free camera for looking the world over.
 * Made before the game's own key and pointer listeners, so it hears them first and keeps them.
 */
await loadReleasedCourses();
const fly = params.has('fly')
  ? createFlyMode(window, stage, Number(params.get('fly')) || 0, await inspectableCourseIds())
  : null;
const touchDevice = isTouchDevice(window);
stage.classList.toggle('touch', touchDevice);

/** `?tune=a|b|c` (any build) picks the music; no parameter is tune a. */
const audio: AudioPort =
  DEV_AIDS && params.has('silent') ? SILENT : createAudioEngine(parseTune(params));
const hud = createHud();
/** Play time: the wall clock with every pause taken out. */
const clock = createPauseClock(() => performance.now());
/**
 * Touch options, in any build: ?steer=buttons swaps the steering drag for two arrows (to compare on
 * a phone), and ?hand=left puts steering on the right and the effort controls on the left.
 */
const touch = createTouchControls(must<HTMLElement>('#touch'), {
  effortMode,
  steer: params.get('steer') === 'buttons' ? 'buttons' : 'drag',
  hand: params.get('hand') === 'left' ? 'left' : 'right',
});
const input = combineInputs(createKeyboardInput(window), touch);
// Hold Shift or C to glance behind: a display key, read by the frame, never an input to the race.
const lookKey = createLookBackKey(window, document);
let lookBackOn = false;
let lookBackAmount = 0;
let lastFrameAt = 0;
const bubble = createRefBubble(() => audio.event('uiTap'), {
  now: () => clock.now(),
  touch: touchDevice,
});
const screens = document.createElement('div');
screens.className = 'screens-layer';
const mute = createMuteButton(
  createOffChoice(store('winters-arcade.sound-off'), (off) => audio.setMuted(off)),
);
const musicChoice = createMusicChoice(store('winters-arcade.music-off'), audio);
const music = createMusicPick(musicChoice, store('winters-arcade.music-tune'), askedTune(params));
const titleMusic = createTitleMusic(audio, musicChoice);
let pauseGame = (): void => undefined;
const pauseButton = createPauseButton(() => pauseGame());
const tracker = createTracker(store('winters-arcade.tally'));
// A best time is kept apart for each size of field: they are different races.
const bestsSuffix =
  raceBestsSuffix(cooperation, leaderFree, parseRefRule(params)) + effortSuffix(effortMode);
let racedFieldSize = field.length;
const normalBests = createBests(store(bestsKey(fieldSize('winters')) + bestsSuffix));
const packBests = createBests(store(bestsKey(field.length) + bestsSuffix));
const bests = {
  best: (course: string, laps?: number) =>
    (fieldSize(course) > 20 ? packBests : normalBests).best(course, laps),
  record: (course: string, seconds: number, laps?: number) =>
    (racedFieldSize > 20 ? packBests : normalBests).record(course, seconds, laps),
};
const coursePick = createCoursePick(store('winters-arcade.course'), featuredCourse());
/** ?flyby: a cutting camera behind the title. ?cam=: a survey camera. Both are cinematic: no HUD, marker or wake. */
const flyby = parseFlyby(params);
const cam = look && params.has('cam') ? look.camera : parseCamera(params, DEV_AIDS);
/** Dev aid: ?motochase=12 parks the ref's moto 12 m ahead of the player to judge its look. */
const motoChase = parseMotoChase(params, DEV_AIDS);
if (flyby && !fly) installFlybyTitle(stage);
let scene: GameScene | null = null;
let easing = false;
let frozen = look ? look.freeze : DEV_AIDS && params.has('freeze');
/** Check aid (?probe&attack=2300): the demo rider makes the lone move from that distance. */
const attackAt = DEV_AIDS && params.has('attack') ? Number(params.get('attack')) : undefined;
let moveMade = false;
/** Dev aid: ?wind=225:7 puts a wind (from degrees : metres per second) on every course. */
const forcedWind = ((): Wind | null => {
  const [from, speed] = (DEV_AIDS ? (params.get('wind') ?? '') : '').split(':').map(Number);
  return from !== undefined &&
    speed !== undefined &&
    Number.isFinite(from) &&
    Number.isFinite(speed)
    ? { from, speed }
    : null;
})();

/**
 * Dev aid: ?surprise=1800&musette=legs pins the wild cards of a course that has them (the place of
 * the surprise prime in lap metres, and what the feed bag holds: one, legs or two).
 */
const forcedWild = (id: CourseId, drawn: Wild): Wild => {
  if (!DEV_AIDS || !courseDefinition(id).wild) return drawn;
  const place = Number(params.get('surprise'));
  const bag = params.get('musette');
  return {
    surprise: params.has('surprise') && Number.isFinite(place) ? place : drawn.surprise,
    musette: (MUSETTES as readonly string[]).includes(bag ?? '') ? (bag as Musette) : drawn.musette,
  };
};

const initialCourse = await resolveInspectionCourse(
  training ? new URLSearchParams('course=early-birds') : params,
  training !== null || DEV_AIDS,
  coursePick.get(),
);
startupMark('courses-ready');
if (training && initialCourse !== 'early-birds') throw new Error('Early Birds could not load');
// Only released picks persist; inspection never leaks into the next ordinary visit.
if (COURSE_IDS.includes(initialCourse)) coursePick.set(initialCourse);

/**
 * How many laps a circuit is raced over: the title's pick, remembered. `?laps=2` picks it too, in
 * any build (it skips nothing). A course that is ridden once stays one lap whatever is picked.
 */
const lapsPick = createLapsPick(store('winters-arcade.laps'));
const askedLaps = Number(params.get('laps'));
if (params.has('laps') && COURSE_IDS.some((id) => lapChoices(id).includes(askedLaps))) {
  lapsPick.set(askedLaps);
}
const lapsOn = (id: CourseId): number => {
  if (trainingMode && id === 'early-birds') return trainingMode.laps;
  if (!COURSE_IDS.includes(id)) return inspectionLaps(id, params.has('laps') ? askedLaps : null);
  const want = lapsPick.chosen() ? lapsPick.get() : courseDefinition(id).laps;
  return lapChoices(id).includes(want) ? want : 1;
};

const { world, readoutsPort, reactions } = createWorlds(
  {
    leaderFree,
    ...(trainingMode?.paced && { transformTrack: tutorial!.trainingTrack }),
    kits: kits.map((kit) => cssColor(kit.jersey)),
    // The helmet is the trim that tells two allies apart on the race panel.
    trims: kits.map((kit) => cssColor(kit.helmet)),
    hud,
    touch,
    audio,
    now: () => clock.now(),
    scene: () => scene,
  },
  initialCourse,
  lapsOn(initialCourse),
);

/** Cost-check aid (?probe&nobody): no body layer, controller or hook at all. */
const bodyOff = bodyDisabled(params, params.has('probe'));
/** The player's body on the screen edge: its own decorative layer, beneath the readouts and the HUD. */
const bodyLayer = createBodyLayer(document, stage);
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const body = createBodyController({
  paint: (paint) => bodyLayer.paint(paint),
  hold: (held) => bodyLayer.setHeld(held),
  floor: TUNING.effort.pushFloor,
  padAt: (s) => world.current.padAt(s),
  audio,
  // ?empty=quack or ?empty=engine picks the sound of a press at empty, in any build (to audition it).
  emptySound: parseEmptySound(params, FEEL.emptySound),
  compact: touchDevice,
  reducedMotion: () => reducedMotion.matches,
  // Dev aid: ?probe&legs=0.1&stack=2 pins the display for screenshots and checks.
  pin: parseBodyPin(params, params.has('probe')),
});

// Readouts go under the HUD layer so pop-ups always paint over them.
stage.append(
  ...(bodyOff ? [] : [bodyLayer.root]),
  world.current.readouts.root,
  hud.root,
  bubble.root,
  screens,
  mute.root,
  pauseButton.root,
);
hud.setVisible(false);
touch.setVisible(false);

const loop = createFrameLoop({
  dt: GAME.dt,
  poll: (dt) => input.poll(dt),
  step: (polled) => {
    easing = polled.ease;
    if (!frozen && (!look || lookWindow.__look) && !fly?.held()) {
      const beforeLesson = training?.state?.phase;
      game.step({
        steer: polled.steer,
        action: polled.actionPressed,
        ease: polled.ease,
        push: polled.push,
      });
      if (!frozen && trainingActive && training && trainingPanel) {
        if (beforeLesson !== 'nice' && training.state.phase === 'nice') audio.event('uiConfirm');
      }
    }
  },
  contextLost: () => scene?.contextLost ?? false,
});

/** The callout director: banners and toasts go through it, on the play clock. Nothing voices a line yet. */
const presenter = createPresenter({
  view: hud,
  now: () => clock.now(),
  timers: createTimers(),
  accent: (rider) => kitAccent(rider, kits),
  // A short screen holds a BIG or a toast under the road bar, not both.
  toastsBesideBig: () => window.matchMedia('(min-height: 701px)').matches,
});
/** What the title says of a course: its labels, with the blurb counting the riders of this field. */
const titleLabels = (labels: CourseLabels, id: string): CourseLabels => ({
  ...labels,
  blurb: fieldBlurb(labels.blurb, id, fieldSize(id), capacity),
});
const stageView = deferredView(async () => {
  const { createStageView } = await import('./app/stageView');
  return createStageView({
    onTutorial: () => location.assign(`${location.pathname}?tutorial`),
    ...tutorialDiscovery(trainingProgress.get(), {
      get length() {
        return window.localStorage.length;
      },
      key: (index) => window.localStorage.key(index),
      getItem: (key) => window.localStorage.getItem(key),
    }),
    ...(training && { skipLesson: () => training.command('skip') }),
    titleMusic,
    screens,
    hud,
    readouts: readoutsPort,
    touch,
    pauseButton,
    bubble,
    touchDevice,
    stage: {
      show: (entries, sink) => scene?.showPodium(entries, sink),
      frame: (beside) => scene?.framePodium(beside),
      hide: () => scene?.hidePodium(),
    },
    onNewRace: () => {
      world.current.painter.reset();
      // The podium's artwork is small and wanted only at the end of the race: fetch it a while after it begins.
      setTimeout(() => scene?.warmPodium(), 3000);
    },
  });
});
const game = createGame({
  touch: touchDevice,
  courses: PICKER_ORDER.map((id) => ({
    id,
    labels: titleLabels(courseDefinition(id).labels, id),
    ...(pickerEvent(id) && { event: pickerEvent(id) }),
    laps: lapChoices(id),
    defaultLaps: courseDefinition(id).laps,
  })),
  ...(!COURSE_IDS.includes(initialCourse) && {
    inspection: {
      id: initialCourse,
      labels: titleLabels(courseDefinition(initialCourse).labels, initialCourse),
      laps: lapChoices(initialCourse),
      defaultLaps: courseDefinition(initialCourse).laps,
    },
  }),
  initialCourse: world.current.courseId,
  ...(!COURSE_IDS.includes(initialCourse)
    ? { initialLaps: lapsOn(initialCourse) }
    : lapsPick.chosen() && { initialLaps: lapsPick.get() }),
  onLaps: (laps) => lapsPick.set(laps),
  activate: (id, laps) => {
    world.activate(id, laps);
    if (COURSE_IDS.includes(id)) coursePick.set(id);
  },
  bests,
  newRace: (wind, wild, seed) => {
    const { track } = world.current;
    if (trainingActive && training) return training.reset(track, seed, wind, wild);
    const plan = planFor(track.course.id);
    racedFieldSize = plan.length;
    return createRace(track, rosterFor(track.course, plan), wind, wild, {
      refRule: parseRefRule(params),
      cooperation,
      effortMode,
      seed,
    });
  },
  // Dev aid: ?seed=1 draws the same wind every time, so two page loads ride the same race.
  drawSeed: () =>
    look || (DEV_AIDS && params.has('seed'))
      ? Number(params.get('seed') ?? 1)
      : Math.floor(Math.random() * 0x100000000),
  windFor: (id, seed) => forcedWind ?? pickWind(courseDefinition(id).winds, seed),
  wildFor: (id, seed) => forcedWild(id, drawWild(courseDefinition(id).wild, seed)),
  advance: (race, control) => {
    if (trainingActive && training) {
      const before = training.state.id;
      const next = training.step(race, control);
      if (!look && (before !== training.state.id || params.get('tutorial') !== training.state.id)) {
        params.set('tutorial', training.state.id);
        history.replaceState(
          null,
          '',
          `${location.pathname}${tutorialResumeSearch(params, training.state.id)}${location.hash}`,
        );
      }
      const destination = graduationTransition(before, training.state.id);
      if (destination) {
        frozen = true;
        location.assign(`${location.pathname}${destination}`);
        return race;
      }
      return next;
    }
    let racing = race;
    if (attackAt !== undefined) {
      if (race.time === 0) moveMade = false;
      const lead = race.riders.slice(1).reduce((m, r) => Math.max(m, r.s), 0);
      if (!moveMade && lead >= attackAt) {
        racing = putInFront(race);
        moveMade = true;
      }
    }
    return stepRace(racing, control, world.current.track);
  },
  autopilot: (race) => autopilot(world.current.track, race, undefined, attackAt),
  finalTable: (race) => {
    const table = results(race, world.current.track);
    // Dev aid: ?place=2 gives the player that finishing place, to look at each prize.
    const want = DEV_AIDS ? Number(params.get('place')) : 0;
    const you = table.findIndex((r) => r.isPlayer);
    if (!(want >= 1 && want <= table.length) || you < 0) return table;
    const moved = [...table];
    const [mine] = moved.splice(you, 1);
    if (mine) moved.splice(want - 1, 0, mine);
    return moved.map((r, i) => ({ ...r, place: i + 1 }));
  },
  reactions: {
    reset: () => reactions.reset(),
    react: (event, race) =>
      trainingActive && trainingMode?.paced
        ? { effects: [], popups: [] }
        : reactions.react(event, race),
    coach: (race) =>
      trainingActive && trainingMode?.paced ? { effects: [], popups: [] } : reactions.coach(race),
    coachPress: (race, pressed) =>
      trainingActive && trainingMode?.paced
        ? { effects: [], popups: [] }
        : reactions.coachPress(race, pressed),
  },
  onQuit: () => {
    if (!trainingActive) return;
    trainingActive = false;
    trainingPanel?.dispose();
    // A fresh title restores the ordinary field, kits and URL settings together.
    location.assign(location.pathname);
  },
  audio,
  tracker,
  bubble,
  presenter,
  now: () => clock.now(),
  input,
  ...(bodyOff ? {} : { body }),
  onFeedback: openFeedbackForm,
  pausables: bodyOff
    ? [loop, clock, presenter, readoutsPort]
    : [loop, clock, presenter, readoutsPort, body],
  view: stageView.view,
  after: (fn, ms) => {
    const handle = setTimeout(fn, ms);
    return () => clearTimeout(handle);
  },
  toggleSound: mute.toggle,
  onSoundChange: mute.onChange,
  music,
  tuneOf: courseTune,
});
const trainingPanel = training
  ? tutorial!.createPanel(
      () => training.command(),
      () => game.quit(),
      () => game.screen === 'racing',
      (held) => {
        input.flush?.();
        audio.setMusicLevel?.(held ? -12 : 0, 0.15);
      },
      (lesson) =>
        scene?.projectRoad(
          teachingRoadPoint(lesson, game.race.riders[0]!.s, centerLine(world.current.track)),
        ) ?? null,
    )
  : null;
if (trainingPanel) {
  trainingPanel.root.hidden = true;
  stage.append(trainingPanel.root);
}
pauseGame = () => game.pause();

/** Frame times (ms) of the last two seconds of racing: a report says how the game was running. */
const frameTimes: number[] = [];
const FRAME_TIMES_KEPT = 120;

const SCREEN_NAMES: Record<typeof game.screen, SnapshotSource['screen']> = {
  title: 'title',
  racing: 'race',
  paused: 'pause',
  finishing: 'results',
  disqualified: 'results',
  podium: 'results',
  results: 'results',
};

/** Everything a feedback report may say about the page and the race, read now and changed by nothing. */
function feedbackSource(): SnapshotSource {
  const race =
    game.screen === 'title'
      ? undefined
      : raceFacts(game.race, world.current.track, game.course, game.seed, GAME.dt);
  return {
    build: typeof __BUILD__ === 'string' ? __BUILD__ : 'dev',
    screen: SCREEN_NAMES[game.screen],
    userAgent: navigator.userAgent,
    viewport: [window.innerWidth, window.innerHeight],
    dpr: window.devicePixelRatio || 1,
    input: touchDevice ? 'touch' : 'keys',
    ...(race && { race }),
    frameTimesMs: frameTimes,
    settings: { sound: !audio.muted, music: !music.off(), laps: game.laps },
  };
}

/**
 * The Feedback button: the form opens over whatever screen it was pressed on. The page behind it
 * is made inert meanwhile (see open.ts), so its keys and focus handling leave the form alone; a
 * pause stays a pause.
 */
function openFeedbackForm(): void {
  const drawn = scene;
  void openFeedback({
    snapshot: feedbackSource,
    ...(drawn && {
      frame: { renderNow: () => drawn.renderNow(), canvas: must<HTMLCanvasElement>('#view') },
    }),
    errors: errorLog,
    onClose: () => undefined,
  });
}

/**
 * Check aid (?probe): publishes the player's state each frame so automated checks can
 * assert that input really moves the rider and that a restart really starts a new race.
 */
const probing = DEV_AIDS && params.has('probe');
// Check aid: lets a check hand the director two pop-ups in one instant, as a race can.
if (probing) {
  (window as unknown as { __wintersPresent?: (popup: Popup) => void }).__wintersPresent = (popup) =>
    presenter.present(popup, clock.now());
}

async function boot(): Promise<void> {
  // Inspection and tutorial visits need their UI before capture or lesson setup.
  if (look || training || fly) await stageView.mount();
  // Before any screen: they ask which keys were already down when they appeared.
  trackKeys(window);
  // Inspection never mounts the public title, whose highlight can replace the requested world.
  if (fly || !COURSE_IDS.includes(initialCourse)) game.start(initialCourse);
  else game.showTitle();
  stage.addEventListener('pointerup', game.wakeAudio);
  // Capture, and the pause key goes no further: a page the game is embedded in can take the
  // keyboard when it sees Esc, and then the key that opened the menu could not close it.
  listenForGlobalShortcuts(
    window,
    () => game.screen,
    () => game.togglePause(),
    () => mute.root.click(),
    () => game.wakeAudio(),
    feedbackOpen,
  );
  // Enter answers the ref too, for as long as Space does. It never boosts: that is Space alone.
  listenForArgueKey(window, () => {
    if (game.screen !== 'racing' || !bubble.argue()) return false;
    audio.event('uiTap');
    return true;
  });
  watchPageLeave(window, document, () => {
    titleMusic.suspend();
    game.autoPause();
  });
  await waitForBannerFont();
  scene = new GameScene(must<HTMLCanvasElement>('#view'), world.current.track, {
    riderCount: field.length,
    riderAppearances: (() => {
      const ids = field.map((r) => r.id);
      const looks = appearanceForField(ids, riderLooks);
      return ids.map((id) => looks.get(id)!);
    })(),
    kits,
    deferActors: !look,
    bales: GAME.bales,
    font: BANNER_FONT,
    // The shipped look is round riders with the toy preset and 540 lines. Dev overrides: ?res=, ?style=,
    // ?riders=default|fine|round and ?cam=side|front|heli|low.
    look: {
      res: parseResolution(params, DEV_AIDS),
      riders: parseRiderModel(params, DEV_AIDS),
      // Dev aid: `?lod=near|far` draws every rider as one model, to compare the two.
      lod: parseLod(params, DEV_AIDS),
      cam,
      style: parseStyle(params, DEV_AIDS),
      // `?picture=a|b|c|d` (any build) overrides the default (d).
      picture: parsePicture(params),
      // `?pixels=750` (any build): a phone's pixel ceiling in thousands, to compare levels.
      phonePixels: parsePhonePixels(params),
    },
  });
  const drawn = scene;
  // Check aid (with ?probe): move the bunch to a lap distance, and read what the crowds drew near the camera.
  if (probing) {
    (window as unknown as { __wintersDebug?: object }).__wintersDebug = {
      seek: (s: number) => game.seek(s),
      objects: () => drawn.probeObjects(),
      podium: () => drawn.podiumMetrics(),
    };
  }
  window.addEventListener('resize', () => drawn.resize());
  window.visualViewport?.addEventListener('resize', () => drawn.resize());

  // Dev aids: ?s=1300 fast-forwards the demo bunch; ?freeze holds it there; ?play skips the title.
  if (training || (DEV_AIDS && (params.has('play') || look?.at != null))) game.start();
  if (DEV_AIDS && !training) game.seek(Number(params.get('s') ?? 0));
  if (look) {
    if (training && look.lesson) {
      training.inspectCard(look.step);
    } else {
      game.inspectRace((race) => setupLookRace(race, world.current.track, look));
    }
    if (look.racer) {
      const { openRacerScreen } = await import('./ui/racerScreen');
      openRacerScreen(screens, () => undefined, true);
    }
  }
  let lookLastFrame = 0;

  let trainingLayout = '';
  let drawnFrames = 0;
  const frame = (now: number): void => {
    if (trainingPanel) trainingPanel.root.hidden = !trainingActive || game.screen !== 'racing';
    const alpha = loop.frame(now);
    const held = game.screen === 'paused';
    const { track, painter, probed } = world.current;
    if (!held) {
      bubble.tick();
      painter.paint({ race: game.race, screen: game.screen, easing, canArgue: bubble.canArgue });
    }
    // Public tutorial telemetry is detached and read-only; ?probe is not needed to play it.
    if (trainingActive && training)
      (window as unknown as { __tutorial?: object }).__tutorial = training.inspect(game.race);
    if (probing) {
      const state = probeState(
        raceMode(game.screen),
        game.race,
        track,
        probed,
        game.screen,
        audio.silenced,
      );
      // The scene is there (the frame is being drawn) and says which course it was built for.
      (window as unknown as { __winters?: object }).__winters = {
        ...state,
        music: {
          state: audio.musicState ?? 'stopped',
          off: audio.musicOff,
          silenced: audio.silenced,
          muted: audio.muted,
        },
        lookBack: lookBackOn,
        lookBackAmount,
        scene: drawn.courseBuild,
        frame: drawn.lastFrame,
        bakery: drawn.bakeState,
        breakdown: drawn.breakdown(),
        riderModels: drawn.riderModels,
      };
    }
    if (!held && !bodyOff)
      body.frame(look && frozen ? game.race.time * 1000 : clock.now(), bodyModeFor(game.screen));
    const flying = flyby && !fly && game.screen === 'title' && !(look?.intro && cam);
    drawn.flyby = flying;
    drawn.fly = fly ? fly.frame(now, track, world.current.courseId) : null;
    drawn.cinematic = flying || cam !== null || fly !== null;
    // The glance back: the key, only while a race is ridden, eased on the frame clock (the pause menu holds the race, not this).
    lookBackOn = lookBackWanted(lookKey.held(), game.screen, drawn.cinematic);
    lookBackAmount = stepLookBack(
      lookBackAmount,
      lookBackOn,
      Math.min(0.1, (now - lastFrameAt) / 1000),
    );
    if (game.screen === 'racing' && lastFrameAt > 0) {
      frameTimes.push(now - lastFrameAt);
      if (frameTimes.length > FRAME_TIMES_KEPT) frameTimes.shift();
    }
    lastFrameAt = now;
    drawn.lookBack = lookBackAmount;
    stage.classList.toggle('cinematic', drawn.cinematic || look?.hud === false);
    const view = frameView(
      game.shown,
      game.race,
      alpha,
      look && (!lookWindow.__look || frozen) ? game.race.time : clock.now() / 1000,
      track,
    );
    const player = game.race.riders[0];
    if (player)
      view.ref = refDisplay(
        game.race.refRule,
        game.race.moto.offset,
        gambleVelocity(game.race),
        player.d,
        player.s,
      );
    const bakedBeforeDraw = drawn.bakeState.pending === 0;
    const inspectedView = look ? lookFrame(view, track) : view;
    if (drawnFrames === 0) startupMark('first-render-start');
    drawn.render(motoChase === null ? inspectedView : placeMotoAhead(inspectedView, motoChase));
    if (drawnFrames === 0) {
      startupMark('first-rendered-frame');
      if (!stageView.ready())
        void afterPaint()
          .then(() => stageView.mount())
          .then(() => startupMark('screens-ready'))
          .catch((error: unknown) => console.error('Screens could not load', error));
    }
    // Paint after the camera and HUD are current, including frozen inspection frames.
    const layout = `${window.innerWidth}:${window.innerHeight}`;
    if (
      trainingActive &&
      training &&
      trainingPanel &&
      (!frozen || !lookWindow.__look || trainingLayout !== layout)
    ) {
      trainingPanel.paint(training.state);
      trainingLayout = layout;
    }
    fly?.afterRender(must<HTMLCanvasElement>('#view'));
    // Counted only after a frame was drawn without throwing: a check that sees it stop knows
    // rendering has stopped, whatever else the page still publishes.
    drawnFrames++;
    if (probing)
      (window as unknown as { __wintersRendered?: number }).__wintersRendered = drawnFrames;
    if (look) {
      lookWindow.__lookFrame = {
        ...lookCost(
          drawn.lastFrame,
          screens.querySelector<HTMLCanvasElement>('.racer-canvas')?.dataset,
        ),
        ms: lookLastFrame ? now - lookLastFrame : 0,
        sequence: drawnFrames,
      };
      lookLastFrame = now;
      if (
        look.racer &&
        screens.querySelector('.racer-status')?.textContent?.includes('unavailable')
      )
        lookWindow.__lookError = 'Racer preview unavailable';
      const previewDrawn =
        !look.racer ||
        screens.querySelector<HTMLCanvasElement>('.racer-canvas')?.dataset['drawn'] === '1';
      if (drawn.contextLost) lookWindow.__lookError = 'WebGL context lost';
      lookWindow.__look =
        !lookWindow.__lookError &&
        lookReady(bakedBeforeDraw && previewDrawn, drawn.bakeState.pending, drawn.contextLost);
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

// The rider design viewer (?riderlab) is a separate view, loaded only when asked for; the game
// does not boot behind it.
if (params.has('riderlab')) void import('./riderlab/lab').then((lab) => lab.startRiderLab());
else if (params.has('vehiclelab'))
  void import('./riderlab/vehicleLab').then((lab) => lab.startVehicleLab());
else void boot();

startupMark('main-module-evaluated');
