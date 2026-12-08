import type { CourseRules } from '../game/courseRules';
import { boardRows } from './board';
import type { Result } from '../game/race';
import type { CourseId, CourseLabels } from '../track/course';
import { boostText, COPY, DQ, LINKS, realRace } from './copy';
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
  return framed ? LINKS.play : location.href;
}

/**
 * The way out to the real race, and the small print that says this is a game: the Register link
 * and the arcade-interpretation line. Both follow the course on offer (`paint`): the game's own
 * words and the Winters links, or the event's own page and the club that puts it on.
 */
function realRaceNodes(handlers: ScreenHandlers): {
  readonly register: HTMLAnchorElement;
  /** The quiet link to the picked race's own page; hidden when it is the Winters Road Race itself. */
  readonly about: HTMLElement;
  readonly fine: HTMLElement;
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
  const credit = document.createTextNode('');
  const fine = el('p', 'fine', text, ' ', link, '.', credit);
  const paint = (id: CourseId): void => {
    const event = handlers.courses.find((c) => c.id === id)?.labels.about;
    const real = realRace(event);
    // Register stays the Winters Road Race's; the race on offer has its own small link.
    about.hidden = !event;
    if (event) {
      aboutLink.href = real.course;
      aboutLink.textContent = COPY.aboutRace(event.event);
    }
    link.href = real.course;
    text.data = real.fine;
    credit.data = real.credit === null ? '' : ` ${real.credit}`;
  };
  paint(handlers.selected());
  return { register, about, fine, paint };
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

/** Anything a key press means something to when it has focus. */
const INTERACTIVE = 'a, button, input, select, textarea, [tabindex]';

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
  const restart = button(COPY.restart, gated(handlers.onRestart));
  const quit = button(COPY.quit, gated(handlers.onQuit));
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
  const buttons = [resume, restart, sound, music, ...optional(feedback), quit];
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

/** An event on the title: the courses that share it, and the one on offer in it. */
interface EventGroup {
  readonly id: string;
  readonly name: string;
  readonly courses: CourseChoice[];
  /** The event is the one the game puts first: its row says so. */
  readonly featured: boolean;
  active: CourseId;
}

/** What a course is called among its event's: its variant, or its choice's name. */
const variantName = (course: CourseChoice): string =>
  course.event?.variant ?? course.labels.choice.name;

/** Before play: what this is, which course to ride, how to play, and the link to the real race. */
export function titleScreen(handlers: ScreenHandlers): HTMLElement {
  const { courses } = handlers;
  let picked = handlers.selected();
  const stage = el('p', 'stage-name');
  const blurb = el('p', 'blurb');
  const wind = el('p', 'wind-line');
  // How many laps: a pick of its own, for a course that can be raced over more than one.
  const real = realRaceNodes(handlers);
  let laps = handlers.laps?.() ?? 1;
  let chosen = handlers.lapsChosen?.() ?? true;
  const offered = (course: CourseChoice): readonly number[] =>
    course.shape !== 'point-to-point' && handlers.onLaps && course.laps && course.laps.length > 1
      ? course.laps
      : [];
  const lapsOf = (course: CourseChoice): number => {
    const want = chosen ? laps : (course.defaultLaps ?? 1);
    return offered(course).includes(want) ? want : 1;
  };
  // The picker offers events: courses that name the same event are one row, told apart on the line below.
  const groups: EventGroup[] = [];
  for (const course of courses) {
    const id = course.event?.id ?? course.id;
    const group = groups.find((g) => g.id === id);
    if (group) group.courses.push(course);
    else {
      groups.push({
        id,
        name: course.event?.name ?? course.labels.choice.name,
        courses: [course],
        featured: course.event?.featured === true,
        active: course.id,
      });
    }
  }
  const groupOf = (id: CourseId): EventGroup =>
    groups.find((g) => g.courses.some((c) => c.id === id)) as EventGroup;
  const courseOn = (group: EventGroup): CourseChoice =>
    group.courses.find((c) => c.id === group.active) as CourseChoice;
  const lengths = groups.map(() => el('span', 'choice-length'));
  const lapCounts = [...new Set(courses.flatMap(offered))].sort((a, b) => a - b);
  const lapButtons = lapCounts.map((count) => {
    const button = el('button', 'btn lap', String(count));
    button.type = 'button';
    button.setAttribute('aria-label', `${count} ${count === 1 ? 'lap' : 'laps'}`);
    button.addEventListener('click', () => pickLaps(count));
    return button;
  });
  // The variants of an event with more than one, a button each; only the picked event's are shown.
  const variantButtons = groups.flatMap((group) =>
    group.courses.length < 2
      ? []
      : group.courses.map((course) => {
          const button = el('button', 'btn lap variant', variantName(course));
          button.type = 'button';
          button.addEventListener('click', () => pick(course.id));
          return { group, course, button };
        }),
  );
  const lapLabel = lapCounts.length > 0 ? el('span', 'laps-label', COPY.laps) : null;
  const lapsRow =
    lapCounts.length > 0 || variantButtons.length > 0
      ? el(
          'div',
          variantButtons.length > 0 ? 'laps with-variants' : 'laps',
          ...variantButtons.map((v) => v.button),
          ...(lapLabel ? [lapLabel] : []),
          ...lapButtons,
        )
      : null;
  const buttons = groups.map((group, i) => {
    const button = el(
      'button',
      'btn choice',
      el('span', 'choice-name', group.name),
      el('span', 'choice-sep', ' · '),
      lengths[i] as HTMLElement,
      ...(group.featured ? [el('span', 'choice-tag', COPY.featured)] : []),
    );
    button.type = 'button';
    button.addEventListener('click', () => {
      pick(group.active);
      handlers.onStart(group.active);
    });
    return button;
  });
  const choices = el('div', 'choices', ...buttons);
  // The BOOST row says where boosts come from on the course on offer, so it follows the pick.
  let boostRow: Text | null = null;
  // The first showing is the course already on offer: only a later move is a highlight to follow.
  let titleReady = false;
  const howto = el(
    'ul',
    'howto',
    ...(handlers.touch ? COPY.howToTouch : COPY.howTo).map(([name, text]) => {
      const words = document.createTextNode(text);
      if (name === 'Boost') boostRow = words;
      return el('li', '', el('b', '', name), words);
    }),
  );
  /** Each event's length and the lap buttons, as the pick of laps stands. The line is always in view. */
  function showLaps(): void {
    groups.forEach((group, i) => {
      const course = courseOn(group);
      const count = lapsOf(course);
      const { length, longer } = course.labels.choice;
      // The whole race's time: the course's own words for that many laps (the laps themselves are the line below's).
      (lengths[i] as HTMLElement).textContent =
        count > 1 ? (longer?.[count] ?? `${count} × ${length}`) : length;
    });
    const on = courses.find((course) => course.id === picked);
    const noLaps = on?.shape === 'point-to-point';
    // Detach lap controls: the button CSS overrides the browser's hidden styling.
    if (noLaps) lapLabel?.remove();
    else if (lapLabel && !lapLabel.parentNode) lapsRow?.append(lapLabel);
    lapCounts.forEach((count, i) => {
      const button = lapButtons[i] as HTMLButtonElement;
      // The buttons say the laps of the course on offer; one it cannot be ridden over is dimmed
      // (a tap on it moves to a course that can).
      if (noLaps) button.remove();
      else if (!button.parentNode) lapsRow?.append(button);
      const shown = on ? lapsOf(on) : laps;
      button.classList.toggle('selected', count === shown);
      button.classList.toggle('off', !!on && count > 1 && !offered(on).includes(count));
      button.setAttribute('aria-pressed', String(count === shown));
    });
  }
  /** Laps belong to a circuit: a pick made while another course is on offer moves the offer to it, in its own event first. */
  function pickLaps(count: number): void {
    const on = courses.find((course) => course.id === picked);
    if (on?.shape === 'point-to-point') return;
    const circuit =
      on && offered(on).includes(count)
        ? on
        : (on && groupOf(on.id).courses.find((course) => offered(course).includes(count))) ||
          courses.find((course) => offered(course).includes(count));
    if (!circuit) return;
    laps = count;
    chosen = true;
    handlers.onLaps?.(count);
    if (circuit.id === picked) showLaps();
    else pick(circuit.id);
  }
  /** The course on offer: the highlight, the line and the blurb all follow it. */
  function pick(id: CourseId): void {
    picked = id;
    if (titleReady) handlers.onHighlight?.(id);
    const group = groupOf(id);
    group.active = id;
    real.paint(id);
    showLaps();
    groups.forEach((g, i) => {
      const on = g === group;
      const button = buttons[i] as HTMLButtonElement;
      button.classList.toggle('selected', on);
      button.setAttribute('aria-pressed', String(on));
    });
    // The options line stands under the highlighted event's own row, so it reads as that event's.
    if (lapsRow) {
      if (courseOn(group).shape === 'point-to-point' && group.courses.length === 1)
        lapsRow.remove();
      else choices.insertBefore(lapsRow, (buttons[groups.indexOf(group)] as Element).nextSibling);
    }
    for (const v of variantButtons) {
      v.button.hidden = v.group !== group;
      v.button.classList.toggle('selected', v.course.id === id);
      v.button.setAttribute('aria-pressed', String(v.course.id === id));
    }
    const course = courseOn(group);
    stage.textContent = course.labels.stage;
    blurb.textContent = course.labels.blurb;
    wind.textContent = handlers.windLine?.(id) ?? '';
    wind.hidden = wind.textContent === '';
    if (boostRow) boostRow.data = boostText(id, handlers.touch === true);
  }
  pick(picked);
  titleReady = true;
  const screen = el(
    'section',
    'screen',
    el(
      'div',
      'card title-card',
      el('h1', 'logo', COPY.logo.race, el('span', '', COPY.logo.tag)),
      stage,
      blurb,
      wind,
      howto,
      el('p', 'menu-label', handlers.touch ? COPY.pickRaceTouch : COPY.pickRace),
      choices,
      el('p', 'keys', COPY.keys),
      el('div', 'row', real.register, ...optional(feedbackLink(handlers))),
      real.fine,
    ),
  );
  // The club's sponsors: a button in the screen's own corner, off the card, so the title is no taller.
  mountClubSponsors(screen);
  // Arrows move the pick; Space and Enter start it, but never from a key that was already down
  // on the way in, and never while the player is still mashing.
  // The arrows move the pick, so arrow-then-Enter is a choice; mashing Space is not.
  const gate = createPressGate({ mashKey: /^(Space| )$/ });
  let wasShown = false;
  /** Up and down: to the next event, on the variant it was last left on. */
  const move = (step: number): void => {
    const at = groups.indexOf(groupOf(picked));
    const next = groups[(at + step + groups.length) % groups.length];
    if (!next) return;
    pick(next.active);
    const row = buttons[groups.indexOf(next)] as HTMLButtonElement;
    const focused = buttons.findIndex((b) => b === document.activeElement);
    if (focused >= 0) row.focus({ preventScroll: true });
    // A list longer than its box scrolls inside it: the picked row stays in view.
    if (typeof row.scrollIntoView === 'function') row.scrollIntoView({ block: 'nearest' });
  };
  /** Left and right: to the next variant of the event; an event with only one has none, so they move as up and down. */
  const moveAcross = (step: number): void => {
    const { courses: variants } = groupOf(picked);
    if (variants.length < 2) return move(step);
    const at = variants.findIndex((c) => c.id === picked);
    pick((variants[(at + step + variants.length) % variants.length] as CourseChoice).id);
  };
  const onKey = (event: KeyboardEvent): void => {
    if (!screen.isConnected) {
      if (wasShown) window.removeEventListener('keydown', onKey);
      return;
    }
    wasShown = true;
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const across = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    const arrow = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
    if (arrow !== 0 || across !== 0) {
      event.preventDefault();
      if (arrow !== 0) move(arrow);
      else moveAcross(across);
      return;
    }
    // A digit picks that many laps of the circuit.
    if (/^[1-9]$/.test(event.key)) {
      pickLaps(Number(event.key));
      return;
    }
    if (event.key !== ' ' && event.key !== 'Enter') return;
    if (event.repeat) return;
    // A link, button or field that has focus keeps its own key: only a course's button (and
    // the page itself) start a race from the keyboard.
    const focused = event.target instanceof Element ? event.target.closest(INTERACTIVE) : null;
    const focusedChoice = buttons.findIndex((b) => b === focused);
    if (focused && focusedChoice < 0) return;
    if (!gate.open()) return;
    // Also stops a focused button turning the same key into a second start.
    event.preventDefault();
    window.removeEventListener('keydown', onKey);
    const group = focusedChoice >= 0 ? groups[focusedChoice] : undefined;
    handlers.onStart(group ? group.active : picked);
  };
  window.addEventListener('keydown', onKey);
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
    const name = el('td', '', r.name);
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
  const real = realRaceNodes(handlers);
  const screen = el(
    'section',
    'screen',
    el(
      'div',
      'card',
      el('h1', dq ? 'logo' : 'place-big', headline),
      time,
      ...(best
        ? [el('p', 'best', `${best.isNew ? COPY.newBest : COPY.best} ${formatTime(best.seconds)}`)]
        : []),
      board(results),
      replay,
      el('div', 'row', real.register, copyLinkButton(), ...optional(feedbackLink(handlers))),
      real.about,
      real.fine,
    ),
  );
  queueMicrotask(() => replay.focus({ preventScroll: true }));
  return screen;
}
