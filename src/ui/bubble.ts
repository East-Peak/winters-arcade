import { ARGUMENTS, COPY, REF_YELL_REPEAT, REF_YELLS } from './copy';
import { el } from './dom';

/**
 * How long the bubble can be argued with, from the yell, in play time. The ref's hold is 1.5 s
 * (the sim's, and it stays the sim's); that was too short to reach the button with a mouse, so
 * the bubble outlasts it. Not on a touch screen: the thumb button argues there, and on a phone a
 * lingering bubble covers the road ahead and the banners.
 */
export const ARGUE_WINDOW_MS = 5000;
/** The ref's answer stays at least this long, however late the argument came. */
export const ANSWER_MS = 2500;

export interface RefBubble {
  readonly root: HTMLElement;
  /** The moto pulls alongside: the ref yells. `bust` counts from 1; `repeat`: a third close call in a minute. */
  yell(bust: number, repeat?: boolean): void;
  /** Tap-to-argue: your excuse, and the ref's answer. Does nothing if already argued. */
  argue(): boolean;
  /**
   * The ref lets the rider go: the one button boosts again. The bubble stays to be argued with,
   * except on a touch screen, where it comes down now.
   */
  release(): void;
  /** Every frame: takes the bubble down once its time is up. */
  tick(): void;
  /** The player's race is over: the ref's last line stays, the argument goes. */
  settle(): void;
  hide(): void;
  /** The ref has you and has not been answered: the one button (Space, the thumb) argues. */
  readonly canArgue: boolean;
  /** Still open to argument, held or let go: the bubble's own button and Enter. */
  readonly open: boolean;
}

export interface RefBubbleOptions {
  /** Play time, ms (the pause-aware clock): a pause does not use the window up. */
  now?: () => number;
  /**
   * A touch screen: the thumb button argues. No key is named on the bubble's button, and the
   * bubble comes down when the ref lets go.
   */
  touch?: boolean;
}

/** The busted scene's dialogue: one yell, one optional excuse, and it never changes the penalty. */
export function createRefBubble(onArgue: () => void, options: RefBubbleOptions = {}): RefBubble {
  const now = options.now ?? (() => performance.now());
  const who = el('small', '', 'Chief referee');
  const excuse = el('em');
  const line = el('span');
  const argueButton = el('button', 'btn ghost', COPY.argue);
  argueButton.type = 'button';
  const touch = options.touch === true;
  const keyCap = touch ? null : el('kbd');
  if (keyCap) {
    // For the eye only: a reader hears ARGUE, and the shortcut from the attribute.
    keyCap.setAttribute('aria-hidden', 'true');
    argueButton.setAttribute('aria-keyshortcuts', 'Space Enter');
    argueButton.append(keyCap);
  }
  const root = el('div', 'bubble', who, excuse, line, argueButton);
  root.hidden = true;
  let bust = 0;
  let argued = true;
  let held = false;
  /** When the bubble comes down by itself; null while hidden, and once settled. */
  let until: number | null = null;

  const hold = (on: boolean) => {
    held = on;
    if (keyCap) keyCap.textContent = on ? COPY.argueKeyHeld : COPY.argueKeyAfter;
  };

  const api: RefBubble = {
    root,
    yell(n, repeat = false) {
      bust = n;
      argued = false;
      hold(true);
      until = now() + ARGUE_WINDOW_MS;
      excuse.textContent = '';
      line.textContent = repeat
        ? REF_YELL_REPEAT
        : (REF_YELLS[Math.min(n, REF_YELLS.length) - 1] ?? '');
      argueButton.hidden = false;
      root.hidden = false;
    },
    argue() {
      if (!api.open) return false;
      argued = true;
      if (until !== null) until = Math.max(until, now() + ANSWER_MS);
      const gag = ARGUMENTS[(bust - 1) % ARGUMENTS.length];
      excuse.textContent = gag ? `You: ${gag.you}` : '';
      line.textContent = gag?.ref ?? '';
      argueButton.hidden = true;
      return true;
    },
    release() {
      hold(false);
      // A settled bubble (disqualified) has no time limit, and stays.
      if (touch && until !== null) api.hide();
    },
    tick() {
      if (until !== null && now() >= until) api.hide();
    },
    settle() {
      argued = true;
      until = null;
      argueButton.hidden = true;
    },
    hide() {
      root.hidden = true;
      argued = true;
      until = null;
    },
    get canArgue() {
      return held && api.open;
    },
    get open() {
      return !argued && !root.hidden;
    },
  };
  argueButton.addEventListener('click', () => {
    if (api.argue()) onArgue();
  });
  return api;
}
