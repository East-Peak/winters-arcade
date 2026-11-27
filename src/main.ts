import './ui/style.css';
import courseProfile from './data/course-profile.json';
import { createAudioEngine } from './audio';
import { SILENT, type AudioPort } from './audioPort';
import { autopilot } from './app/autopilot';
import { createCourseSwitch, type CourseBound } from './app/courseWorld';
import { BANNER_FONT, waitForBannerFont } from './app/fonts';
import { createFrameLoop } from './app/frameLoop';
import { createGame } from './app/game';
import { createHudPainter, type HudPainter } from './app/hudPaint';
import { isPauseKey, watchPageLeave } from './app/pageEvents';
import { createPresenter, kitAccent } from './app/presenter';
import { createRaceReactions, type Popup, type RaceReactions } from './app/raceEffects';
import { raceMode } from './app/screenFlow';
import { createStageView } from './app/stageView';
import { GAME } from './game/config';
import { frameView } from './game/frame';
import { probeCourse, probeState } from './game/probe';
import { createRace, results, stepRace } from './game/race';
import { combineInputs, createKeyboardInput, createTouchControls, isTouchDevice } from './input';
import { cssColor, KITS } from './render/palette';
import { GameScene } from './render/scene';
import {
  COURSE_IDS,
  courseDefinition,
  loadTrack,
  PICKER_ORDER,
  type CourseId,
  type Track,
} from './track';
import { createRefBubble } from './ui/bubble';
import { createBests, createCoursePick } from './ui/courseMemory';
import { createHud } from './ui/hud';
import { createMuteButton } from './ui/muteButton';
import { createPauseButton } from './ui/pauseButton';
import { trackKeys } from './ui/pressGate';
import { createReadouts, type Readouts } from './ui/readouts';
import { createPauseClock, createTimers } from './ui/timers';
import { browserStore, createTracker } from './ui/tally';

function must<T extends Element>(selector: string): T {
  const node = document.querySelector<T>(selector);
  if (!node) throw new Error(`missing ${selector}`);
  return node;
}

const params = new URLSearchParams(location.search);
/**
 * Check and screenshot aids (?play, ?s=, ?freeze, ?silent, ?course=) work in development and, in
 * a built page, only alongside ?probe — so a shared link can never skip the title
 * screen with its Register link and its "arcade interpretation" label.
 */
const DEV_AIDS = import.meta.env.DEV || params.has('probe');
const stage = must<HTMLElement>('#stage');
const touchDevice = isTouchDevice(window);
stage.classList.toggle('touch', touchDevice);

const audio: AudioPort = DEV_AIDS && params.has('silent') ? SILENT : createAudioEngine();
const hud = createHud();
/** Play time: the wall clock with every pause taken out. */
const clock = createPauseClock(() => performance.now());
const touch = createTouchControls(must<HTMLElement>('#touch'));
const input = combineInputs(createKeyboardInput(window), touch);
const bubble = createRefBubble(() => audio.event('uiTap'));
const screens = document.createElement('div');
const mute = createMuteButton(audio);
let pauseGame = (): void => undefined;
const pauseButton = createPauseButton(() => pauseGame());
const tracker = createTracker(browserStore('winters-arcade.tally'));
const bests = createBests(browserStore('winters-arcade.bests'));
const coursePick = createCoursePick(
  browserStore('winters-arcade.course'),
  PICKER_ORDER[0] ?? COURSE_IDS[0] ?? 'slice',
);
let scene: GameScene | null = null;
let easing = false;
const frozen = DEV_AIDS && params.has('freeze');

/** `?course=` is a check aid: it also becomes the remembered pick, so a reload keeps it. */
const asked = DEV_AIDS ? params.get('course') : null;
if (asked && (COURSE_IDS as readonly string[]).includes(asked)) coursePick.set(asked as CourseId);

/**
 * Everything bound to a course, built together and replaced together: the track, the readouts
 * (the minimap, the climb card), the HUD painter, the reactions and the probe's course.
 */
interface World extends CourseBound {
  readonly track: Track;
  readonly readouts: Readouts;
  readonly painter: HudPainter;
  readonly reactions: RaceReactions;
  readonly probed: ReturnType<typeof probeCourse>;
}

function buildWorld(courseId: CourseId): World {
  const track = loadTrack(courseId);
  /** Reading the race: where everyone is on the climb, who is suffering, where the ref is. */
  const readouts = createReadouts({
    track,
    loop: courseProfile.points,
    kits: KITS.map((kit) => cssColor(kit.jersey)),
  });
  readouts.setVisible(false);
  return {
    courseId,
    track,
    readouts,
    painter: createHudPainter({ track, hud, touch, readouts, audio, now: () => clock.now() }),
    reactions: createRaceReactions(track),
    probed: probeCourse(track),
  };
}

const world = createCourseSwitch<World>(
  {
    build: buildWorld,
    mount(next, previous) {
      if (!previous) return;
      // The new readouts take the old one's place on the page, shown or hidden as it was.
      next.readouts.setVisible(!previous.readouts.root.hidden);
      previous.readouts.root.replaceWith(next.readouts.root);
      scene?.loadCourse(next.track);
    },
    dispose: (old) => old.readouts.dispose(),
  },
  coursePick.get(),
);

/** What the stage, the pause menu and the game hold: always the current course's readouts. */
const readoutsPort: Pick<Readouts, 'setVisible' | 'reset' | 'pause' | 'resume'> = {
  setVisible: (visible) => world.current.readouts.setVisible(visible),
  reset: () => world.current.readouts.reset(),
  pause: () => world.current.readouts.pause(),
  resume: () => world.current.readouts.resume(),
};
const reactions: RaceReactions = {
  react: (event, race) => world.current.reactions.react(event, race),
  coach: (race) => world.current.reactions.coach(race),
  coachPress: (race, pressed) => world.current.reactions.coachPress(race, pressed),
  reset: () => world.current.reactions.reset(),
};

// Readouts go under the HUD layer so pop-ups always paint over them.
stage.append(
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
    if (!frozen) {
      game.step({
        steer: polled.steer,
        action: polled.actionPressed,
        ease: polled.ease,
        push: polled.push,
      });
    }
  },
  contextLost: () => scene?.contextLost ?? false,
});

/** The callout director: banners and toasts go through it, on the play clock. Nothing voices a line yet. */
const presenter = createPresenter({
  view: hud,
  now: () => clock.now(),
  timers: createTimers(),
  accent: kitAccent,
  // A short screen holds a BIG or a toast under the road bar, not both.
  toastsBesideBig: () => window.matchMedia('(min-height: 701px)').matches,
});
const game = createGame({
  touch: touchDevice,
  courses: PICKER_ORDER.map((id) => ({ id, labels: courseDefinition(id).labels })),
  initialCourse: world.current.courseId,
  activate: (id) => {
    world.activate(id);
    coursePick.set(id);
  },
  bests,
  newRace: () => createRace(world.current.track),
  advance: (race, control) => stepRace(race, control, world.current.track),
  autopilot: (race) => autopilot(world.current.track, race),
  finalTable: (race) => results(race, world.current.track),
  reactions,
  audio,
  tracker,
  bubble,
  presenter,
  now: () => clock.now(),
  input,
  pausables: [loop, clock, presenter, readoutsPort],
  view: createStageView({
    screens,
    hud,
    readouts: readoutsPort,
    touch,
    pauseButton,
    bubble,
    touchDevice,
    onNewRace: () => world.current.painter.reset(),
  }),
  after: (fn, ms) => {
    const handle = setTimeout(fn, ms);
    return () => clearTimeout(handle);
  },
  toggleSound: mute.toggle,
  onSoundChange: mute.onChange,
});
pauseGame = () => game.pause();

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
  // Before any screen: they ask which keys were already down when they appeared.
  trackKeys(window);
  game.showTitle();
  stage.addEventListener('pointerup', game.wakeAudio);
  window.addEventListener('keydown', (event) => {
    if (isPauseKey(event)) game.togglePause();
    else if (event.key.toLowerCase() === 'm') mute.root.click();
    else game.wakeAudio();
  });
  watchPageLeave(window, document, game.autoPause);
  await waitForBannerFont();
  scene = new GameScene(must<HTMLCanvasElement>('#view'), world.current.track, {
    riderCount: game.race.riders.length,
    bales: GAME.bales,
    font: BANNER_FONT,
  });
  const drawn = scene;
  window.addEventListener('resize', () => drawn.resize());
  window.visualViewport?.addEventListener('resize', () => drawn.resize());

  // Dev aids: ?s=1300 fast-forwards the demo bunch; ?freeze holds it there; ?play skips the title.
  if (DEV_AIDS && params.has('play')) game.start();
  if (DEV_AIDS) game.seek(Number(params.get('s') ?? 0));

  const frame = (now: number): void => {
    const alpha = loop.frame(now);
    const held = game.screen === 'paused';
    const { track, painter, probed } = world.current;
    if (!held) {
      painter.paint({ race: game.race, screen: game.screen, easing, canArgue: bubble.canArgue });
    }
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
        scene: drawn.courseBuild,
        frame: drawn.lastFrame,
      };
    }
    drawn.render(frameView(game.shown, game.race, alpha, clock.now() / 1000, track));
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

void boot();
