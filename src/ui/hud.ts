import type { ContextAction } from '../game/types';
import { el } from './dom';
import { formatTime } from './format';
import { createTimers } from './timers';

export interface HudState {
  place: number;
  riders: number;
  time: number;
  penaltySeconds: number;
  legs: number;
  /** What the Legs are doing right now. */
  legsState: 'cruising' | 'drafting' | 'pushing' | 'easing' | 'empty';
  /** Boosts in hand, and the most that can be carried. */
  boosts: number;
  boostSlots: number;
  /** Boosts alight at once: 0 when not boosting. */
  stack: number;
  action: ContextAction | 'argue';
}

export type PopupTone = 'good' | 'warn' | 'cool';

export interface Hud {
  readonly root: HTMLElement;
  update(state: HudState): void;
  popup(text: string, tone?: PopupTone): void;
  /** Take every pop-up down at once (a disqualification says nothing else). */
  clearPopups(): void;
  /** The pause menu is up: pop-ups hold still, and their lifetimes stop running down. */
  pause(): void;
  resume(): void;
  setVisible(visible: boolean): void;
}

const ACTION_LABEL: Record<HudState['action'], string> = {
  attack: 'BOOST',
  argue: 'ARGUE',
  none: '—',
};
const LEGS_LABEL: Record<HudState['legsState'], string> = {
  cruising: 'LEGS',
  drafting: 'LEGS · DRAFT',
  pushing: 'LEGS · PUSHING',
  easing: 'LEGS · EASING',
  empty: 'LEGS · EMPTY',
};
const POPUP_MS = 1900;
const MAX_POPUPS = 2;

/**
 * The in-race display. Top row: place, the Legs bar (stamina — pushing spends it, it
 * comes back by itself) and the clock. Off to the right, on its own: the boosts — how
 * many are in hand, how many are alight, and what the one button does right now.
 * Feedback arrives as pop-ups.
 */
export function createHud(): Hud {
  const place = el('b');
  const of = el('span');
  const clock = el('span');
  const penalty = el('small');
  const fill = el('i');
  const legsTag = el('span', '', 'LEGS');
  const bar = el('div', 'hud-bar', fill);
  const pips = el('div', 'hud-pips');
  const stack = el('b', 'hud-stack');
  const hintKey = el('kbd', '', 'SPACE');
  const hintLabel = el('span');
  const hint = el('div', 'hud-hint', hintKey, hintLabel);
  const boosts = el(
    'div',
    'hud-boosts',
    el('div', 'hud-boosts-title', el('span', '', 'BOOSTS'), stack),
    pips,
    hint,
  );
  const timers = createTimers();
  const popups = el('div', 'popups');
  popups.setAttribute('aria-live', 'polite');

  const root = el(
    'div',
    'hud-layer',
    el(
      'div',
      'hud',
      el('div', 'hud-place', place, of),
      el('div', 'hud-legs', el('div', 'hud-legs-label', legsTag), bar),
      el('div', 'hud-clock', clock, penalty),
    ),
    boosts,
    popups,
  );

  // Only touch the DOM when a displayed value actually changes.
  const last = {
    legsTag: '',
    place: '',
    of: '',
    clock: '',
    penalty: '',
    fill: '',
    bar: '',
    pips: '',
    stack: '',
    hint: '',
  };
  const set = (key: keyof typeof last, value: string, apply: (v: string) => void): void => {
    if (last[key] === value) return;
    last[key] = value;
    apply(value);
  };

  return {
    root,
    update(state) {
      set('place', String(state.place), (v) => (place.textContent = v));
      set('of', `/${state.riders}`, (v) => (of.textContent = v));
      set('clock', formatTime(state.time), (v) => (clock.textContent = v));
      set(
        'penalty',
        state.penaltySeconds > 0 ? `+${state.penaltySeconds} SEC` : '',
        (v) => (penalty.textContent = v),
      );
      set(
        'fill',
        `${Math.round(Math.min(1, Math.max(0, state.legs)) * 100)}%`,
        (v) => (fill.style.width = v),
      );
      set('bar', state.legsState, (v) => (bar.className = `hud-bar ${v}`));
      set('legsTag', LEGS_LABEL[state.legsState], (v) => {
        legsTag.textContent = v;
        legsTag.className = state.legsState;
      });
      set('pips', `${state.boosts}/${state.boostSlots}/${state.stack}`, () => {
        // Burning boosts sit at the head of the row, alight; then what is in hand; then empty slots.
        pips.replaceChildren(
          ...Array.from({ length: state.boostSlots }, (_, i) =>
            el('u', i < state.stack ? 'lit' : i < state.stack + state.boosts ? '' : 'spent'),
          ),
        );
      });
      set('stack', state.stack > 1 ? `×${state.stack}` : '', (v) => (stack.textContent = v));
      set('hint', state.action, () => {
        hintLabel.textContent = ACTION_LABEL[state.action];
        hint.classList.toggle('off', state.action === 'none');
      });
    },
    popup(text, tone = 'good') {
      const node = el('div', `popup ${tone === 'good' ? '' : tone}`, text);
      popups.append(node);
      while (popups.children.length > MAX_POPUPS) popups.firstElementChild?.remove();
      timers.after(() => node.remove(), POPUP_MS);
    },
    clearPopups() {
      timers.clear();
      popups.replaceChildren();
    },
    pause() {
      timers.pause();
      root.classList.add('paused');
    },
    resume() {
      timers.resume();
      root.classList.remove('paused');
    },
    setVisible(visible) {
      root.hidden = !visible;
    },
  };
}
