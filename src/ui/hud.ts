import type { ContextAction } from '../game/types';
import { el } from './dom';
import { formatTime } from './format';

export interface HudState {
  place: number;
  riders: number;
  time: number;
  penaltySeconds: number;
  legs: number;
  matches: number;
  matchesAtStart: number;
  attacking: boolean;
  /** Sitting in a wake right now: the bar says so. */
  drafting: boolean;
  /** Easing off the pedals: Legs are coming back. */
  easing: boolean;
  action: ContextAction | 'argue';
}

export type PopupTone = 'good' | 'warn' | 'cool';

export interface Hud {
  readonly root: HTMLElement;
  update(state: HudState): void;
  popup(text: string, tone?: PopupTone): void;
  setVisible(visible: boolean): void;
}

const ACTION_LABEL: Record<HudState['action'], string> = {
  grab: 'GRAB',
  attack: 'ATTACK',
  argue: 'ARGUE',
  none: '—',
};
const POPUP_MS = 1900;
const MAX_POPUPS = 2;

/**
 * The in-race display: place, clock, and one effort bar (Legs) with matches as notches
 * under it. Feedback arrives as pop-ups; there are no other meters to watch.
 */
export function createHud(): Hud {
  const place = el('b');
  const of = el('span');
  const clock = el('span');
  const penalty = el('small');
  const fill = el('i');
  const draftTag = el('span', '', 'LEGS');
  const bar = el('div', 'hud-bar', fill);
  const matches = el('div', 'hud-matches');
  const hintKey = el('kbd', '', 'SPACE');
  const hintLabel = el('span');
  const hint = el('div', 'hud-hint', hintKey, hintLabel);
  const popups = el('div', 'popups');
  popups.setAttribute('aria-live', 'polite');

  const root = el(
    'div',
    'hud-layer',
    el(
      'div',
      'hud',
      el('div', 'hud-place', place, of),
      el(
        'div',
        'hud-legs',
        el('div', 'hud-legs-label', draftTag, el('span', '', 'MATCHES')),
        bar,
        matches,
      ),
      el('div', 'hud-clock', clock, penalty),
    ),
    popups,
    hint,
  );

  // Only touch the DOM when a displayed value actually changes.
  const last = {
    draft: '',
    place: '',
    of: '',
    clock: '',
    penalty: '',
    fill: '',
    bar: '',
    matches: '',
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
      set(
        'bar',
        state.attacking ? 'surge' : state.legs < 0.25 ? 'low' : '',
        (v) => (bar.className = `hud-bar ${v}`),
      );
      set(
        'draft',
        state.easing ? 'LEGS · EASING' : state.drafting ? 'LEGS · DRAFT' : 'LEGS',
        (v) => {
          draftTag.textContent = v;
          draftTag.classList.toggle('drafting', state.drafting || state.easing);
        },
      );
      set('matches', `${state.matches}/${state.matchesAtStart}`, () => {
        matches.replaceChildren(
          ...Array.from({ length: state.matchesAtStart }, (_, i) =>
            el('u', i < state.matches ? '' : 'spent'),
          ),
        );
      });
      set('hint', state.action, () => {
        hintLabel.textContent = ACTION_LABEL[state.action];
        hint.classList.toggle('off', state.action === 'none');
      });
    },
    popup(text, tone = 'good') {
      const node = el('div', `popup ${tone === 'good' ? '' : tone}`, text);
      popups.append(node);
      while (popups.children.length > MAX_POPUPS) popups.firstElementChild?.remove();
      setTimeout(() => node.remove(), POPUP_MS);
    },
    setVisible(visible) {
      root.hidden = !visible;
    },
  };
}
