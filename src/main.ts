import './ui/style.css';
import courseProfile from './data/course-profile.json';
import { createAudioEngine } from './audio';
import { SILENT, type AudioPort } from './audioPort';
import { autopilot } from './app/autopilot';
import { BANNER_FONT, waitForBannerFont } from './app/fonts';
import { createFrameLoop } from './app/frameLoop';
import { createGame } from './app/game';
import { createHudPainter } from './app/hudPaint';
import { isPauseKey, watchPageLeave } from './app/pageEvents';
import { createPresenter, kitAccent } from './app/presenter';
import { createRaceReactions, type Popup } from './app/raceEffects';
import { raceMode } from './app/screenFlow';
import { createStageView } from './app/stageView';
import { GAME } from './game/config';
import { frameView } from './game/frame';
import { probeCourse, probeState } from './game/probe';
import { createRace, results, stepRace } from './game/race';
import { combineInputs, createKeyboardInput, createTouchControls, isTouchDevice } from './input';
import { cssColor, KITS } from './render/palette';
import { GameScene } from './render/scene';
import { DEFAULT_COURSE_ID, loadTrack, realSpan } from './track';
import { createRefBubble } from './ui/bubble';
import { createHud } from './ui/hud';
import { createMuteButton } from './ui/muteButton';
import { createPauseButton } from './ui/pauseButton';
import { trackKeys } from './ui/pressGate';
import { createReadouts } from './ui/readouts';
import { createPauseClock, createTimers } from './ui/timers';
import { browserStore, createTracker } from './ui/tally';

function must<T extends Element>(selector: string): T {
  const node = document.querySelector<T>(selector);
  if (!node) throw new Error(`missing ${selector}`);
  return node;
}

const params = new URLSearchParams(location.search);
/**
 * Check and screenshot aids (?play, ?s=, ?freeze, ?silent) work in development and, in
 * a built page, only alongside ?probe — so a shared link can never skip the title
 * screen with its Register link and its "arcade interpretation" label.
 */
const DEV_AIDS = import.meta.env.DEV || params.has('probe');
const track = loadTrack(DEFAULT_COURSE_ID);
const stage = must<HTMLElement>('#stage');
const touchDevice = isTouchDevice(window);
stage.classList.toggle('touch', touchDevice);

const audio: AudioPort = DEV_AIDS && params.has('silent') ? SILENT : createAudioEngine();
const hud = createHud();
/** Play time: the wall clock with every pause taken out. */
const clock = createPauseClock(() => performance.now());
/** Reading the race: where everyone is on the climb, who is suffering, where the ref is. */
const readouts = createReadouts({
  track,
  loop: courseProfile.points,
  sliceRealMetres: realSpan(track.course),
  kits: KITS.map((kit) => cssColor(kit.jersey)),
});
const touch = createTouchControls(must<HTMLElement>('#touch'));
const input = combineInputs(createKeyboardInput(window), touch);
const bubble = createRefBubble(() => audio.event('uiTap'));
const screens = document.createElement('div');
const mute = createMuteButton(audio);
let pauseGame = (): void => undefined;
const pauseButton = createPauseButton(() => pauseGame());
// Readouts go under the HUD layer so pop-ups always paint over them.
stage.append(readouts.root, hud.root, bubble.root, screens, mute.root, pauseButton.root);
hud.setVisible(false);
readouts.setVisible(false);
touch.setVisible(false);

const painter = createHudPainter({ track, hud, touch, readouts, audio, now: () => clock.now() });
const tracker = createTracker(browserStore('winters-arcade.tally'));
let scene: GameScene | null = null;
let easing = false;
const frozen = DEV_AIDS && params.has('freeze');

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
  newRace: () => createRace(track),
  advance: (race, control) => stepRace(race, control, track),
  autopilot: (race) => autopilot(track, race),
  finalTable: (race) => results(race, track),
  reactions: createRaceReactions(track),
  audio,
  tracker,
  bubble,
  presenter,
  now: () => clock.now(),
  input,
  pausables: [loop, clock, presenter, readouts],
  view: createStageView({
    screens,
    hud,
    readouts,
    touch,
    pauseButton,
    bubble,
    touchDevice,
    onNewRace: () => painter.reset(),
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
const probedCourse = probeCourse(track);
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
  scene = new GameScene(must<HTMLCanvasElement>('#view'), track, {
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
    if (!held) {
      painter.paint({ race: game.race, screen: game.screen, easing, canArgue: bubble.canArgue });
    }
    if (probing) {
      const state = probeState(
        raceMode(game.screen),
        game.race,
        track,
        probedCourse,
        game.screen,
        audio.silenced,
      );
      (window as unknown as { __winters?: object }).__winters = state;
    }
    drawn.render(frameView(game.shown, game.race, alpha, clock.now() / 1000, track));
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

void boot();
