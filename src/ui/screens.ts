import { courseDefinition } from '../track/courses';
import { courseCredits, courseSourcesDialog } from './courseCredits';
import { riderName } from './riderName';
import type { TitleMusic } from '../audio/titleMusic';
import { overlayOpen } from './overlay';
import type { UiSound } from '../seasonPicker/navigation';
import type { CourseRules } from '../game/courseRules';
import { seasonTitle } from './seasonTitle';
import { boardRows } from './board';
import type { Result } from '../game/race';
import type { CourseId, CourseLabels } from '../track/course';
import { COPY, TUTORIAL_COPY, DQ, LINKS, realRace } from './copy';
import type { BestTime } from './courseMemory';
import { mountClubSponsors } from './clubSponsors';
import { el } from './dom';
import { formatGap, formatTime, ordinal } from './format';
import { createPressGate, PRESS_SETTLE_MS } from './pressGate';

/** How long the results must be on screen before Replay responds. */
export const REPLAY_GRACE_MS = PRESS_SETTLE_MS;

/** A course on the title screen: what it is called and says of itself. */
export interface CourseChoice extends CourseRules {
  readonly id: CourseId;
  /** The event it is offered under: courses naming the same event are one row, told apart by their variant. Absent: a row of its own. */
  readonly event?:
    | {
        readonly id: string;
        readonly name: string;
        readonly variant?: string;
        readonly featured?: boolean;
      }
    | undefined;
  readonly labels: CourseLabels;
  /** The numbers of laps it can be raced over; absent or one entry means it is ridden once. */
  readonly laps?: readonly number[];
  /** The laps it is raced over until the player picks a number: absent means one. */
  readonly defaultLaps?: number;
}

export interface ScreenHandlers {
  onTutorial?(): void;
  tutorialNew?: boolean;
  trainingNew?: boolean;
  titleMusic?: TitleMusic;
  titleEntry?: 'menu' | 'picker';
  onChangeRace?(): void;
  onUiSound?(sound: UiSound): void;
  /** The courses to pick from, in the order shown. */
  courses: readonly CourseChoice[];
  /** The course picked now (the one remembered, until the player picks another). */
  selected(): CourseId;
  /** The number of laps picked now (a course that is ridden once ignores it). */
  laps?(): number;
  /** Has the player picked a number of laps? If not, each course shows its own default. Absent means yes. */
  lapsChosen?(): boolean;
  /** Pick a number of laps for the next race. */
  onLaps?(laps: number): void;
  /** The course now highlighted moved (not the first showing): the game may bring its world to it once it rests. */
  onHighlight?(course: CourseId): void;
  /** Start a race on this course. */
  onStart(course: CourseId): void;
  onReplay(): void;
  onRegister(): void;
  /** Open the feedback form; the title and the results show a Feedback button only when it is given. */
  onFeedback?(): void;
  /** A touch device: show the thumb controls in the how-to instead of the keys. */
  touch?: boolean;
  /** Today's wind on a course, as the title says it ("Wind: southwest, breezy"); none when absent. */
  windLine?(course: CourseId): string;
}

/** Inside a host frame the page's own address is a sandbox URL nobody can open: share the public one. */
function shareUrl(): string {
  let framed = true;
  try {
    framed = window.top !== window.self;
  } catch {
    // A cross-origin parent: definitely framed.
  }
  return framed ? LINKS.play : new URL(location.pathname, location.origin).href;
}

/**
 * The way out to the real race, and the small print that says this is a game: the Register link
 * and the arcade-interpretation line. Both follow the course on offer (`paint`): the game's own
 * words and the Winters links, or the event's own page and the club that puts it on.
 */
function realRaceNodes(
  handlers: ScreenHandlers,
  creditsInDialog = false,
): {
  readonly register: HTMLAnchorElement;
  /** The quiet link to the picked race's own page; hidden when it is the Winters Road Race itself. */
  readonly about: HTMLElement;
  readonly fine: HTMLElement;
  /** Results only: the Course sources button and the dialog it opens; the title lists them inline. */
  readonly sources: ReturnType<typeof courseSourcesDialog> | null;
  paint(id: CourseId): void;
} {
  const register = el('a', 'btn link', COPY.registerCta);
  register.target = '_blank';
  register.rel = 'noopener';
  register.href = realRace().register;
  register.addEventListener('click', () => handlers.onRegister());
  const aboutLink = el('a', '');
  aboutLink.target = '_blank';
  aboutLink.rel = 'noopener';
  const about = el('p', 'about-race', aboutLink);
  const link = el('a', '', COPY.courseLink);
  link.target = '_blank';
  link.rel = 'noopener';
  const text = document.createTextNode('');
  const sources = creditsInDialog ? courseSourcesDialog() : null;
  const credits = el('div');
  const fine = el('div', 'fine', el('p', '', text, ' ', link, '.'), ...(sources ? [] : [credits]));
  const paint = (id: CourseId): void => {
    let event = handlers.courses.find((c) => c.id === id)?.labels.about;
    if (!event) {
      try {
        event = courseDefinition(id).labels.about;
      } catch (error) {
        // An unavailable calendar course has not been registered for inspection.
        if (!(error instanceof RangeError)) throw error;
      }
    }
    const real = realRace(event);
    // Register stays the Winters Road Race's; the race on offer has its own small link.
    about.hidden = !event;
    if (event) {
      aboutLink.href = real.course;
      aboutLink.textContent = COPY.aboutRace(event.event);
    }
    link.href = real.course;
    text.data = real.fine;
    if (sources) sources.paint(id);
    else credits.replaceChildren(courseCredits(id));
  };
  paint(handlers.selected());
  return { register, about, fine, sources, paint };
}

function copyLinkButton(): HTMLButtonElement {
  const button = el('button', 'btn ghost', COPY.copyLink);
  button.type = 'button';
  button.addEventListener('click', () => {
    const done = (text: string): void => {
      button.textContent = text;
      setTimeout(() => (button.textContent = COPY.copyLink), 2200);
    };
    // The clipboard can be missing or refused (older apps, some in-app browsers).
    const write = navigator.clipboard?.writeText(shareUrl());
    if (!write) return done(COPY.copyFailed);
    write.then(
      () => done(COPY.copied),
      () => done(COPY.copyFailed),
    );
  });
  return button;
}

const optional = <T>(node: T | null): T[] => (node ? [node] : []);

/** The quiet Feedback button of the title and the results. */
function feedbackLink(handlers: ScreenHandlers): HTMLButtonElement | null {
  const { onFeedback } = handlers;
  if (!onFeedback) return null;
  const node = el('button', 'btn ghost feedback-btn', COPY.feedback);
  node.type = 'button';
  node.addEventListener('click', () => onFeedback());
  return node;
}

function button(label: string, onClick: () => void): HTMLButtonElement {
  const node = el('button', 'btn', label);
  node.type = 'button';
  node.addEventListener('click', onClick);
  return node;
}

/** The pause menu ignores presses for this long after it appears or the window comes back, ms. */
export const PAUSE_GRACE_MS = 250;

/** A toggle item of the pause menu: Sound, or Music. */
export interface PauseToggle {
  /** The toggle's words for the state it is in now. */
  label(): string;
  /** Is it off? */
  off(): boolean;
  toggle(): void;
  /** Told whenever it changes, by any route. */
  subscribe(onChange: () => void): () => void;
}

export interface PauseHandlers {
  onSkipLesson?(): void;
  onResume(): void;
  onRestart(): void;
  onQuit(): void;
  /** Open the feedback form; the menu shows a Feedback item only when it is given. */
  onFeedback?(): void;
  /** Told whenever the sound changes, by any route (this menu, the M key, the corner button). */
  sound: PauseToggle;
  /** The tune alone: its own choice, kept whether or not the sound is on. */
  music: PauseToggle;
}

/**
 * Listens on the window or document for as long as `screen` is on the page, and lets go the
 * first time it finds it gone (screens are made before they are attached).
 */
function listenWhileShown(
  screen: HTMLElement,
  listeners: readonly [EventTarget, string, (event: Event) => void][],
): void {
  let wasShown = false;
  // The functions actually registered, kept so the very same ones are let go.
  const registered = listeners.map(([target, type, fn]) => {
    const heard = (event: Event): void => {
      if (!screen.isConnected) {
        if (wasShown) stop();
        return;
      }
      wasShown = true;
      if (type === 'keydown' && overlayOpen()) return;
      fn(event);
    };
    return [target, type, heard] as const;
  });
  const stop = (): void => {
    for (const [target, type, heard] of registered) target.removeEventListener(type, heard);
  };
  for (const [target, type, heard] of registered) target.addEventListener(type, heard);
}

/**
 * The pause menu: Resume, Restart, Sound, Music, Quit to title. Arrows move the cursor (the bike
 * must not steer from under it), Enter or Space presses the one it is on, and a tap works as
 * on every other screen. Like them it ignores a key still down from the race or a sprinter
 * mashing Space: the menu can appear in the middle of either. The gate is re-armed when the
 * window gets its focus back, so the click or key press that returns to the page (an iframe
 * game, an auto-pause) is not also a choice from the menu.
 */
export function pauseScreen(handlers: PauseHandlers): HTMLElement {
  // The arrows move the cursor here, so Enter right after one is not a mash; Space still is.
  // The player opened this menu, so a click on an item is a choice: no quiet spell to wait out.
  const arm = () => createPressGate({ mashKey: /^(Space| )$/, deliberateGraceMs: PAUSE_GRACE_MS });
  let gate = arm();
  const gated = (action: () => void) => (): void => {
    if (gate.open()) action();
  };
  const resume = button(COPY.resume, gated(handlers.onResume));
  const restart = button(
    handlers.onSkipLesson ? TUTORIAL_COPY.restartLesson : COPY.restart,
    gated(handlers.onRestart),
  );
  const quit = button(
    handlers.onSkipLesson ? TUTORIAL_COPY.quitTutorial : COPY.quit,
    gated(handlers.onQuit),
  );
  /** A Sound or Music item: its words and aria-pressed follow the handler, whoever changed it. */
  const toggleItem = (toggle: PauseToggle): HTMLButtonElement => {
    const item = button(toggle.label(), () => undefined);
    const paint = (): void => {
      item.textContent = toggle.label();
      item.setAttribute('aria-pressed', String(toggle.off()));
    };
    item.addEventListener('click', gated(toggle.toggle));
    paint();
    const unsubscribe = toggle.subscribe(() => {
      if (item.isConnected) paint();
      else unsubscribe();
    });
    return item;
  };
  const sound = toggleItem(handlers.sound);
  const music = toggleItem(handlers.music);
  const { onFeedback } = handlers;
  const feedback = onFeedback ? button(COPY.feedback, gated(onFeedback)) : null;
  feedback?.classList.add('feedback-btn');
  const skip = handlers.onSkipLesson
    ? button(TUTORIAL_COPY.skipLesson, gated(handlers.onSkipLesson))
    : null;
  const buttons = [resume, ...optional(skip), restart, sound, music, ...optional(feedback), quit];
  const screen = el('section', 'screen pause', el('div', 'card pause-card', ...buttons));

  const moveCursor = (step: number): void => {
    const at = buttons.findIndex((b) => b === document.activeElement);
    const last = buttons.length - 1;
    const next = at < 0 ? (step > 0 ? 0 : last) : (at + step + buttons.length) % buttons.length;
    buttons[next]?.focus();
  };
  // At the window, not the menu: a click on the backdrop moves focus off the items.
  listenWhileShown(screen, [
    [
      window,
      'keydown',
      (event) => {
        const key = (event as KeyboardEvent).key;
        const step = key === 'ArrowDown' ? 1 : key === 'ArrowUp' ? -1 : 0;
        if (step === 0) return;
        event.preventDefault();
        moveCursor(step);
      },
    ],
    [window, 'focus', () => (gate = arm())],
    [
      document,
      'visibilitychange',
      () => {
        if (document.visibilityState === 'visible') gate = arm();
      },
    ],
  ]);
  // A click on the backdrop must not strand the keyboard: focus goes back to the last item.
  let cursor: HTMLElement = resume;
  screen.addEventListener('focusin', (event) => {
    if (event.target instanceof HTMLElement && buttons.includes(event.target as HTMLButtonElement))
      cursor = event.target;
  });
  screen.addEventListener('focusout', (event) => {
    if (event.relatedTarget instanceof Node && screen.contains(event.relatedTarget)) return;
    queueMicrotask(() => {
      if (screen.isConnected && !screen.contains(document.activeElement))
        cursor.focus({ preventScroll: true });
    });
  });
  queueMicrotask(() => resume.focus({ preventScroll: true }));
  return screen;
}

/** Season picker; the existing real-race CTA, feedback, and sponsors stay on the title. */
export function titleScreen(handlers: ScreenHandlers): HTMLElement {
  const real = realRaceNodes(handlers);
  const footer = el('div', 'title-extras', el('div', 'row', real.register));
  const screen = seasonTitle(handlers, footer, real.paint, [real.fine]);
  // The public picker cannot highlight an inspection-only course. Its initial
  // fallback must not replace the active course's source credits.
  if (!handlers.courses.some((course) => course.id === handlers.selected()))
    real.paint(handlers.selected());
  const sponsors = mountClubSponsors(screen);
  screen
    .querySelector('.season-footer')!
    .append(...optional(feedbackLink(handlers)), sponsors.button);
  return screen;
}

function board(results: readonly Result[]): HTMLTableElement {
  const winner = results[0]?.totalTime ?? null;
  const table = el('table', 'board');
  for (const r of boardRows(results)) {
    if (r === 'gap') {
      table.append(el('tr', 'gap', el('td', '', '…'), el('td', ''), el('td', '')));
      continue;
    }
    const time =
      r.status === 'dq'
        ? 'DQ'
        : r.totalTime === null
          ? 'DNF'
          : r.place === 1 || winner === null
            ? formatTime(r.totalTime)
            : formatGap(r.totalTime - winner);
    const name = el('td', '', riderName(r));
    if (r.penaltySeconds > 0) name.append(el('span', 'pen', `+${r.penaltySeconds}s`));
    const row = el(
      'tr',
      r.isPlayer ? 'you' : '',
      el('td', '', r.totalTime === null ? '—' : String(r.place)),
      name,
      el('td', '', time),
    );
    table.append(row);
  }
  return table;
}

/** After the line: placing, time, penalties, an instant replay and the real race. */
export function resultsScreen(
  results: readonly Result[],
  handlers: ScreenHandlers,
  best: BestTime | null = null,
): HTMLElement {
  const you = results.find((r) => r.isPlayer);
  const dq = !you || you.totalTime === null;
  const headline = dq ? DQ.headline : ordinal(you.place);
  const time = el('p', 'result-time');
  if (dq) {
    time.className = 'blurb';
    time.textContent = DQ.body;
  } else {
    time.append(formatTime(you.totalTime ?? 0));
    if (you.penaltySeconds > 0)
      time.append(el('small', '', `includes +${you.penaltySeconds} s from the ref`));
  }
  // A key still held from the race (or from skipping the podium), or a sprinter still
  // mashing Space, must not restart the run before the results have been seen.
  const gate = createPressGate();
  const replay = button(COPY.replay, () => {
    if (gate.open()) handlers.onReplay();
  });
  const real = realRaceNodes(handlers, true);
  const screen = el(
    'section',
    'screen',
    el(
      'div',
      'card results-card',
      el('h1', dq ? 'logo' : 'place-big', headline),
      time,
      ...(best
        ? [el('p', 'best', `${best.isNew ? COPY.newBest : COPY.best} ${formatTime(best.seconds)}`)]
        : []),
      board(results),
      el(
        'div',
        'row results-actions',
        replay,
        ...optional(
          handlers.onChangeRace
            ? button(COPY.changeRace, () => {
                if (gate.open()) handlers.onChangeRace?.();
              })
            : null,
        ),
      ),
      el(
        'div',
        'row results-links',
        real.register,
        copyLinkButton(),
        ...optional(feedbackLink(handlers)),
        ...(real.sources ? [real.sources.trigger, real.sources.dialog] : []),
      ),
      real.about,
      real.fine,
    ),
  );
  listenWhileShown(screen, [
    [
      window,
      'keydown',
      (event) => {
        const key = event as KeyboardEvent;
        if (key.key === 'Escape' && !key.repeat && !key.ctrlKey && !key.metaKey && !key.altKey) {
          event.preventDefault();
          handlers.onChangeRace?.();
        }
      },
    ],
  ]);
  queueMicrotask(() => replay.focus({ preventScroll: true }));
  return screen;
}
