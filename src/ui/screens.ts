import type { Result } from '../game/race';
import { COPY, DQ, LINKS } from './copy';
import { el } from './dom';
import { formatGap, formatTime, ordinal } from './format';
import { createPressGate, PRESS_SETTLE_MS } from './pressGate';

/** How long the results must be on screen before Replay responds. */
export const REPLAY_GRACE_MS = PRESS_SETTLE_MS;

export interface ScreenHandlers {
  onStart(): void;
  onReplay(): void;
  onRegister(): void;
  /** A touch device: show the thumb controls in the how-to instead of the keys. */
  touch?: boolean;
}

function registerLink(handlers: ScreenHandlers): HTMLAnchorElement {
  const link = el('a', 'btn link', COPY.registerCta);
  link.href = LINKS.register;
  link.target = '_blank';
  link.rel = 'noopener';
  link.addEventListener('click', () => handlers.onRegister());
  return link;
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

/** The label and the way out to the real thing, together: this is a game, the course is over there. */
function disclaimer(): HTMLElement {
  const link = el('a', '', COPY.courseLink);
  link.href = LINKS.course;
  link.target = '_blank';
  link.rel = 'noopener';
  return el('p', 'fine', COPY.disclaimer, ' ', link, '.');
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

/** Anything a key press means something to when it has focus. */
const INTERACTIVE = 'a, button, input, select, textarea, [tabindex]';

function button(label: string, onClick: () => void): HTMLButtonElement {
  const node = el('button', 'btn', label);
  node.type = 'button';
  node.addEventListener('click', onClick);
  return node;
}

export interface PauseHandlers {
  onResume(): void;
  onRestart(): void;
  onQuit(): void;
  sound: {
    /** The toggle's words for the state it is in now. */
    label(): string;
    /** Is the sound off? */
    off(): boolean;
    toggle(): void;
    /** Told whenever the sound changes, by any route (this menu, the M key, the corner button). */
    subscribe(onChange: () => void): () => void;
  };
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
 * The pause menu: Resume, Restart, Sound, Quit to title. Arrows move the cursor (the bike
 * must not steer from under it), Enter or Space presses the one it is on, and a tap works as
 * on every other screen. Like them it ignores a key still down from the race or a sprinter
 * mashing Space: the menu can appear in the middle of either. The gate is re-armed when the
 * window gets its focus back, so the click or key press that returns to the page (an iframe
 * game, an auto-pause) is not also a choice from the menu.
 */
export function pauseScreen(handlers: PauseHandlers): HTMLElement {
  // The arrows move the cursor here, so Enter right after one is not a mash; Space still is.
  const arm = () => createPressGate({ mashKey: /^(Space| )$/ });
  let gate = arm();
  const gated = (action: () => void) => (): void => {
    if (gate.open()) action();
  };
  const resume = button(COPY.resume, gated(handlers.onResume));
  const restart = button(COPY.restart, gated(handlers.onRestart));
  const quit = button(COPY.quit, gated(handlers.onQuit));
  const sound = button(handlers.sound.label(), () => undefined);
  const paintSound = (): void => {
    sound.textContent = handlers.sound.label();
    sound.setAttribute('aria-pressed', String(handlers.sound.off()));
  };
  sound.addEventListener('click', gated(handlers.sound.toggle));
  paintSound();
  const buttons = [resume, restart, sound, quit];
  const screen = el('section', 'screen pause', el('div', 'card pause-card', ...buttons));
  const unsubscribe = handlers.sound.subscribe(() => {
    if (screen.isConnected) paintSound();
    else unsubscribe();
  });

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

/** Before play: what this is, how to play, and the link to the real race. */
export function titleScreen(handlers: ScreenHandlers): HTMLElement {
  const startButton = button(COPY.start, handlers.onStart);
  const [winters = '', arcade = ''] = COPY.title.split(' ');
  const screen = el(
    'section',
    'screen',
    el(
      'div',
      'card title-card',
      el('h1', 'logo', winters, el('span', '', arcade)),
      el('p', 'stage-name', COPY.stage),
      el('p', 'blurb', COPY.blurb),
      el(
        'ul',
        'howto',
        ...(handlers.touch ? COPY.howToTouch : COPY.howTo).map(([name, text]) =>
          el('li', '', el('b', '', name), text),
        ),
      ),
      startButton,
      el('p', 'keys', COPY.keys),
      el('div', 'row', registerLink(handlers)),
      disclaimer(),
    ),
  );
  // Space and Enter start the race too (the screen lists "Space boost"), but never from a
  // key that was already down on the way in, and never while the player is still mashing.
  const gate = createPressGate();
  let wasShown = false;
  const onKey = (event: KeyboardEvent): void => {
    if (!screen.isConnected) {
      if (wasShown) window.removeEventListener('keydown', onKey);
      return;
    }
    wasShown = true;
    if (event.key !== ' ' && event.key !== 'Enter') return;
    if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
    // A link, button or field that has focus keeps its own key: only the start button (and
    // the page itself) start the race from the keyboard.
    const focused = event.target instanceof Element ? event.target.closest(INTERACTIVE) : null;
    if (focused && focused !== startButton) return;
    if (!gate.open()) return;
    // Also stops the focused start button turning the same key into a second start.
    event.preventDefault();
    window.removeEventListener('keydown', onKey);
    handlers.onStart();
  };
  window.addEventListener('keydown', onKey);
  return screen;
}

function board(results: readonly Result[]): HTMLTableElement {
  const winner = results[0]?.totalTime ?? null;
  const table = el('table', 'board');
  for (const r of results) {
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
export function resultsScreen(results: readonly Result[], handlers: ScreenHandlers): HTMLElement {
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
  const screen = el(
    'section',
    'screen',
    el(
      'div',
      'card',
      el('h1', dq ? 'logo' : 'place-big', headline),
      time,
      board(results),
      replay,
      el('div', 'row', registerLink(handlers), copyLinkButton()),
      disclaimer(),
    ),
  );
  queueMicrotask(() => replay.focus({ preventScroll: true }));
  return screen;
}
