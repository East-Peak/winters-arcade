import './ui/style.css';
import { createAudioEngine } from './audio';
import { SILENT, type AudioPort } from './audioPort';
import { GAME } from './game/config';
import { holdLaneSteer } from './game/dynamics';
import { frameView } from './game/frame';
import { createRace, livePlace, results, stepRace } from './game/race';
import { createSweepJudge, isNewsFromRider, isNewsKom } from './game/news';
import { raceReadout } from './game/readout';
import { raceSituation } from './game/situation';
import type { Control, Race, RaceEvent } from './game/types';
import { combineInputs, createKeyboardInput, createTouchControls, isTouchDevice } from './input';
import { GameScene } from './render/scene';
import { canPush, isHeld, TUNING } from './sim';
import { finishLine, loadSliceTrack, occurrences, raceDistance, sampleAt, sectorAt } from './track';
import courseProfile from './data/course-profile.json';
import { KITS } from './render/palette';
import { createRefBubble } from './ui/bubble';
import { buttonAction } from './ui/buttonAction';
import { createContactLatch } from './ui/contact';
import { POPUPS, bottlePopup, komPopup } from './ui/copy';
import { createEmptyBoostNag } from './ui/emptyBoost';
import { createHud } from './ui/hud';
import { createPodium, type Podium } from './ui/podium';
import { trackKeys } from './ui/pressGate';
import { createReadouts } from './ui/readouts';
import { resultsScreen, titleScreen, type ScreenHandlers } from './ui/screens';
import { browserStore, createTracker } from './ui/tally';

const FONT_CSS =
  'https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@500;600;700&family=Bungee&display=swap';
const BANNER_FONT = "'Bungee', Impact, 'Arial Black', sans-serif";
/** How long to wait for the banner typeface before drawing the course with the fallback. */
const FONT_WAIT_MS = 1200;
/** The results appear this long after the line (or the third whistle). */
const RESULTS_DELAY_MS = 900;
/** A disqualification lingers longer, so the ref's last line can be read. */
const DQ_DELAY_MS = 2600;

function must<T extends Element>(selector: string): T {
  const node = document.querySelector<T>(selector);
  if (!node) throw new Error(`missing ${selector}`);
  return node;
}

/** The demo rider behind the title screen: holds the lane, leans against the corners. */
function autopilot(race: Race, lane = 1.8): Control {
  const me = race.riders[0];
  if (!me) return { steer: 0, action: false };
  const { curvature } = sampleAt(track, me.s);
  const hold = holdLaneSteer(me.v, curvature);
  return { steer: Math.max(-1, Math.min(1, (lane - me.d) * 1.6 + hold)), action: false };
}

const params = new URLSearchParams(location.search);
/**
 * Check and screenshot aids (?play, ?s=, ?freeze, ?silent) work in development and, in
 * a built page, only alongside ?probe — so a shared link can never skip the title
 * screen with its Register link and its "arcade interpretation" label.
 */
const DEV_AIDS = import.meta.env.DEV || params.has('probe');
const track = loadSliceTrack();
/** The sweep judge and the climb card follow the first KOM and the end of the first feed zone. */
const firstKomAt = occurrences(track.course, 'kom')[0]?.at ?? 0;
const firstFeedEnd = occurrences(track.course, 'feed')[0]?.end ?? 0;
const stage = must<HTMLElement>('#stage');
const touchDevice = isTouchDevice(window);
stage.classList.toggle('touch', touchDevice);

const tracker = createTracker(browserStore('winters-arcade.tally'));
const audio: AudioPort = DEV_AIDS && params.has('silent') ? SILENT : createAudioEngine();
const hud = createHud();
const { sectors } = track.course;
const firstSector = sectors[0];
const lastSector = sectors[sectors.length - 1];
/** Reading the race: where everyone is on the climb, who is suffering, where the ref is. */
const readouts = createReadouts({
  track,
  loop: courseProfile.points,
  sliceRealMetres: [firstSector?.realStartM ?? 0, lastSector?.realEndM ?? 0],
  kits: KITS.map((kit) => `#${kit.jersey.toString(16).padStart(6, '0')}`),
});
const touch = createTouchControls(must<HTMLElement>('#touch'));
const input = combineInputs(createKeyboardInput(window), touch);
const bubble = createRefBubble(() => audio.event('uiTap'));
const screens = document.createElement('div');
const muteButton = document.createElement('button');
muteButton.type = 'button';
muteButton.className = 'mute';
const paintMute = (): void => {
  muteButton.textContent = audio.muted ? 'Sound off' : 'Sound on';
  muteButton.setAttribute('aria-pressed', String(audio.muted));
};
muteButton.addEventListener('click', () => {
  audio.setMuted(!audio.muted);
  paintMute();
  // Don't leave focus on the toggle: a focused button would swallow the steering keys.
  muteButton.blur();
});
paintMute();
// Readouts go under the HUD layer so pop-ups always paint over them.
stage.append(readouts.root, hud.root, bubble.root, screens, muteButton);
hud.setVisible(false);
readouts.setVisible(false);
touch.setVisible(false);

type Mode = 'title' | 'racing' | 'over';
let mode: Mode = 'title';
let race = createRace();
/** The step before `race`: frames are drawn between the two. */
let shown = race;
let runs = 0;
let audioReady = false;
let climbCardShown = false;
/** The player is easing off right now (for the HUD). */
let easing = false;
let podium: Podium | null = null;
let sweep = createSweepJudge(firstKomAt);
let lineWarnedAt = -Infinity;
let wasOverLine = false;
/** Each kind of contact says its piece once, until the player has been clear a while. */
const baleContact = createContactLatch();
const offRoadContact = createContactLatch();
const emptyNag = createEmptyBoostNag();

const handlers: ScreenHandlers = {
  touch: touchDevice,
  onStart: () => startRace(),
  onReplay: () => startRace(),
  onRegister: () => tracker.track('register'),
};

function startRace(): void {
  tracker.track(runs === 0 ? 'start' : 'replay');
  runs += 1;
  race = createRace();
  // The start gesture is consumed: a Space start must not also fire the first boost.
  input.flush();
  mode = 'racing';
  sweep = createSweepJudge(firstKomAt);
  wasOverLine = false;
  baleContact.reset();
  offRoadContact.reset();
  emptyNag.reset();
  podium?.dispose();
  podium = null;
  screens.replaceChildren();
  bubble.hide();
  hud.setVisible(true);
  readouts.reset();
  readouts.setVisible(true);
  climbCardShown = false;
  touch.setVisible(touchDevice);
  audio.stopMusic();
  audioReady = false;
  wakeAudio();
}

/**
 * Sound may only begin inside a tap or key press, and the first attempt can fail (the
 * synth code is still downloading, or an in-app browser refuses). The race never waits
 * for it: every later tap or key press while racing simply tries again.
 */
function wakeAudio(): void {
  if (audioReady || mode !== 'racing') return;
  void audio.start().then((ok) => {
    if (!ok || audioReady || mode !== 'racing') return;
    audioReady = true;
    audio.startMusic();
  });
}

function endRace(): void {
  mode = 'over';
  touch.setVisible(false);
  // Nothing left to argue about: Space does nothing now. After a disqualification the ref's
  // last line stays up to be read, without the button.
  if (race.phase === 'disqualified') bubble.settle();
  else bubble.hide();
  const final = race;
  tracker.track(final.phase === 'disqualified' ? 'disqualified' : 'finish');
  setTimeout(
    () => {
      if (mode !== 'over' || race !== final) return;
      hud.setVisible(false);
      readouts.setVisible(false);
      bubble.hide();
      const table = results(final, track);
      const showResults = (): void => {
        if (mode !== 'over' || race !== final) return;
        podium?.dispose();
        podium = null;
        screens.replaceChildren(resultsScreen(table, handlers));
      };
      // The podium is instant, then the numbers. A rider who didn't finish gets no
      // ceremony: the podium calls straight through to the results.
      podium = createPodium({ results: table, kits: podiumKits(final), onDone: showResults });
      screens.replaceChildren(podium.root);
    },
    final.phase === 'disqualified' ? DQ_DELAY_MS : RESULTS_DELAY_MS,
  );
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

function react(event: RaceEvent): void {
  switch (event.type) {
    case 'grab':
      if (event.rider !== 0) return;
      hud.popup(bottlePopup(event.boost));
      return audio.event('grab');
    case 'feedAhead':
      return hud.popup(POPUPS.feedAhead, 'cool');
    case 'missedBottle':
      return hud.popup(POPUPS.missedBottle, 'warn');
    case 'attack':
      if (event.rider !== 0) return;
      hud.popup(POPUPS.boost[Math.max(1, race.riders[0]?.effort.stack ?? 1) - 1] ?? 'Boost!');
      return audio.event('attack');
    case 'windUp': {
      // The tell: called out so a newcomer learns what the rocking bike means — for a rider
      // close enough to be seen rocking.
      if (!isNewsFromRider(race, event.rider)) return;
      const name = race.riders[event.rider]?.profile.name ?? 'Someone';
      return hud.popup(`${name} is winding it up!`, 'cool');
    }
    case 'lastKilometre':
      audio.setHurry(true);
      return hud.popup(POPUPS.lastKilometre, 'warn');
    case 'crash':
      // The rules say so every step the rider is in the bales; the player hears it once.
      if (event.rider !== 0 || !baleContact.step(true, race.time)) return;
      hud.popup(POPUPS.hayBale, 'warn');
      return audio.event('closeCall');
    case 'pickup': {
      // Someone else got there first: say who, so the missing cup makes sense.
      if (event.rider !== 0) {
        if (!isNewsFromRider(race, event.rider)) return;
        const name = race.riders[event.rider]?.profile.name ?? 'Someone';
        return hud.popup(`${name} took the espresso!`, 'cool');
      }
      hud.popup(POPUPS.pickup);
      return audio.event('grab');
    }
    case 'sittingIn':
      hud.popup(POPUPS.sittingIn, 'cool');
      return audio.event('sittingIn');
    case 'closeCall':
      sweep.spoil(race.riders[0]?.s ?? 0);
      hud.popup(POPUPS.closeCall, 'warn');
      return audio.event('closeCall');
    case 'bust':
      sweep.spoil(race.riders[0]?.s ?? 0);
      tracker.track('bust');
      bubble.yell(event.busts);
      return audio.event('bust');
    case 'released':
      bubble.hide();
      hud.popup(POPUPS.released, 'warn');
      return audio.event('released');
    case 'kom': {
      const name = race.riders[event.rider]?.profile.name ?? '';
      // Race news, but only from the summit's neighbourhood: further back it is noise.
      if (event.rider !== 0) {
        return isNewsKom(race, event, track.course) ? hud.popup(`KOM: ${name}`, 'cool') : undefined;
      }
      hud.popup(komPopup(event.boost), 'good');
      return audio.event('kom');
    }
    case 'disqualified':
      // Nothing may say "back in the race" above the ref's last word.
      hud.clearPopups();
      return audio.event('disqualified');
    case 'finish':
      if (event.rider === 0) audio.event('finish');
      return;
  }
}

/** Things worth telling the player that the race rules themselves don't announce. */
function coach(): void {
  const player = race.riders[0];
  if (!player) return;
  const overLine = player.d < TUNING.centerline.overLineD;
  if (overLine && !wasOverLine && race.time - lineWarnedAt > 3 && !isHeld(player.penalty)) {
    lineWarnedAt = race.time;
    hud.popup(POPUPS.yellowLine, 'warn');
  }
  wasOverLine = overLine;
  // Said on leaving the tarmac, and not again until the player has been back on it a while.
  if (offRoadContact.step(player.offRoad, race.time)) hud.popup(POPUPS.offRoad, 'warn');

  // "Clean line" only for a player who rode the whole sweep on the legal side of the line.
  if (sweep.step(player.s, { overLine, offRoad: player.offRoad }) === true) {
    hud.popup(POPUPS.cleanLine);
  }
}

function step(control: Control): void {
  shown = race;
  if (mode === 'racing') {
    let action = control.action;
    // While the ref has you, the button argues instead.
    if (action && bubble.canArgue && bubble.argue()) {
      audio.event('uiTap');
      action = false;
    }
    const me = race.riders[0];
    if (
      me &&
      emptyNag.step(
        {
          pressed: action,
          matches: me.effort.matches,
          burning: me.effort.attackTimeLeft > 0,
          held: isHeld(me.penalty),
          racing: race.phase === 'racing',
        },
        race.time,
      )
    ) {
      hud.popup(POPUPS.noBoosts, 'warn');
    }
    race = stepRace(
      race,
      { steer: control.steer, action, ease: control.ease === true, push: control.push === true },
      track,
    );
    race.events.forEach(react);
    coach();
    if (race.phase !== 'racing') endRace();
  } else if (mode === 'title') {
    race = stepRace(race, autopilot(race), track);
    if (race.phase !== 'racing') race = createRace();
  }
}

function paintHud(): void {
  const player = race.riders[0];
  if (!player || mode === 'title') return;
  const action = buttonAction(mode, bubble.canArgue, race.action);
  const { effort } = player;
  const legsState = easing
    ? 'easing'
    : player.pushing
      ? 'pushing'
      : !canPush(effort)
        ? 'empty'
        : player.draft > 0
          ? 'drafting'
          : 'cruising';
  hud.update({
    place: livePlace(race),
    riders: race.riders.length,
    time: player.finishTime ?? race.time,
    penaltySeconds: player.penalty.penaltySeconds,
    legs: effort.legs,
    legsState: mode === 'racing' ? legsState : 'cruising',
    boosts: effort.matches,
    boostSlots: TUNING.effort.maxMatches,
    stack: effort.stack,
    action,
  });
  // While the ref has you, the one button argues — on the phone's button too.
  touch.setAction(action === 'argue' ? 'ARGUE' : action === 'attack' ? 'BOOST' : null);
  readouts.update({ readout: raceReadout(race, track), situation: raceSituation(race, track) });
  if (!climbCardShown && mode === 'racing' && player.s >= firstFeedEnd) {
    climbCardShown = true;
    readouts.showClimbCard();
  }
  audio.setTerrain(sampleAt(track, player.s).grade);
  audio.setSection(sectorAt(track, player.s).musicLift);
}

/**
 * The display faces are a nicety: fetched without blocking first paint, with fallbacks
 * in the CSS. Resolves once the stylesheet has arrived (or failed), so the caller can
 * then ask for a specific face.
 */
function loadFonts(): Promise<void> {
  return new Promise((resolve) => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = FONT_CSS;
    link.addEventListener('load', () => resolve());
    link.addEventListener('error', () => resolve());
    document.head.append(link);
  });
}

/**
 * Check aid (?probe): publishes the player's state each frame so automated checks can
 * assert that input really moves the rider and that a restart really starts a new race.
 */
const probing = DEV_AIDS && params.has('probe');
/** The course as the checks need it: set pieces at race distance, so no check carries a number of its own. */
const probeCourse = {
  laps: track.course.laps,
  lapLength: track.length,
  raceDistance: raceDistance(track.course),
  feeds: occurrences(track.course, 'feed').map((f) => ({
    id: f.occurrence,
    start: f.start,
    handUp: f.handUp,
    end: f.end,
  })),
  koms: occurrences(track.course, 'kom').map((k) => ({ id: k.occurrence, at: k.at })),
  kites: occurrences(track.course, 'kite').map((k) => ({ id: k.occurrence, at: k.at })),
  finish: { id: finishLine(track.course).occurrence, at: finishLine(track.course).at },
};
/**
 * Has this rider been handed the bottle of the feed zone they are at (or last passed)? With a
 * zone to come and none behind, the first one's.
 */
function bottleNow(r: Race['riders'][number]): boolean {
  const feeds = occurrences(track.course, 'feed');
  const at = feeds.filter((f) => f.start <= r.s).pop() ?? feeds[0];
  return at !== undefined && r.bottlesTaken.includes(at.occurrence);
}
function publishProbe(): void {
  const player = race.riders[0];
  (window as unknown as { __winters?: object }).__winters = {
    mode,
    time: race.time,
    s: player?.s ?? 0,
    d: player?.d ?? 0,
    busts: player?.penalty.busts ?? 0,
    // The whole field, for play-test drivers that ride like a person would.
    phase: race.phase,
    action: race.action,
    course: probeCourse,
    moto: { s: race.moto.s, d: race.moto.d, watching: race.moto.watching },
    pickups: race.pickups.map((p) => ({ s: p.s, d: p.d, taken: p.taken })),
    riders: race.riders.map((r) => ({
      id: r.profile.id,
      s: r.s,
      d: r.d,
      v: r.v,
      legs: r.effort.legs,
      boosts: r.effort.matches,
      boosting: r.effort.attackTimeLeft > 0,
      stack: r.effort.stack,
      pushing: r.pushing,
      easing: r.easing,
      windUp: r.windUp,
      draft: r.draft,
      offRoad: r.offRoad,
      held: r.holdCap !== null,
      bottleTaken: bottleNow(r),
      bottlesTaken: r.bottlesTaken,
      finishTime: r.finishTime,
    })),
  };
}

async function boot(): Promise<void> {
  // Before any screen: they ask which keys were already down when they appeared.
  trackKeys(window);
  screens.replaceChildren(titleScreen(handlers));
  stage.addEventListener('pointerup', wakeAudio);
  window.addEventListener('keydown', (event) => {
    if (event.key.toLowerCase() === 'm') muteButton.click();
    else wakeAudio();
  });
  // Give the banner typeface a moment; draw with the fallback rather than hold the first frame.
  const banner = loadFonts().then(() => document.fonts?.load(`32px ${BANNER_FONT}`));
  await Promise.race([
    banner.catch(() => undefined),
    new Promise((resolve) => setTimeout(resolve, FONT_WAIT_MS)),
  ]);
  const scene = new GameScene(must<HTMLCanvasElement>('#view'), track, {
    riderCount: race.riders.length,
    bales: GAME.bales,
    font: BANNER_FONT,
  });
  window.addEventListener('resize', () => scene.resize());
  window.visualViewport?.addEventListener('resize', () => scene.resize());

  // Dev aids: ?s=1300 fast-forwards the demo bunch; ?freeze holds it there; ?play skips the title.
  if (DEV_AIDS && params.has('play')) startRace();
  const seek = DEV_AIDS ? Number(params.get('s') ?? 0) : 0;
  while (seek > 0 && race.phase === 'racing' && (race.riders[0]?.s ?? Infinity) < seek) {
    race = stepRace(race, autopilot(race), track);
  }
  const frozen = DEV_AIDS && params.has('freeze');

  let last = performance.now();
  let bank = 0;
  const frame = (now: number): void => {
    // A backgrounded tab returns with a huge gap: never simulate more than a quarter second of it.
    bank = Math.min(0.25, bank + (now - last) / 1000);
    last = now;
    // No picture, no race: if the browser takes the GPU away, hold everything until it is back.
    if (scene.contextLost) bank = 0;
    while (bank >= GAME.dt) {
      const polled = input.poll(GAME.dt);
      easing = polled.ease;
      if (!frozen) {
        step({
          steer: polled.steer,
          action: polled.actionPressed,
          ease: polled.ease,
          push: polled.push,
        });
      }
      bank -= GAME.dt;
    }
    paintHud();
    if (probing) publishProbe();
    scene.render(frameView(shown, race, bank / GAME.dt, now / 1000, track));
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

void boot();
