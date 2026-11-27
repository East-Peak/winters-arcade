import type { Situation } from '../game/situation';
import type { ContextAction } from '../game/types';
import { el } from './dom';
import { formatTime } from './format';
import { holdKey, type Held } from './readouts/hold';
import { chaseText, stateKey, stateView, type StateKey } from './readouts/tag';

/** What the you panel reads of the race: the tag (where you are) and the chase assist. */
export type HudSituation = Pick<Situation, 'groups' | 'ahead' | 'away' | 'offTheBack' | 'chase'>;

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
  situation: HudSituation;
}

export type PopupTone = 'good' | 'warn' | 'cool';

/** One banner to put up: the callout director decides which and when; the HUD only draws it. */
export interface BannerSpec {
  readonly id: number;
  readonly text: string;
  readonly size: 'big' | 'toast';
  readonly tone?: PopupTone;
  /** A rider's kit colour as CSS, for the toast that is about them. */
  readonly accent?: string;
}

export interface Hud {
  readonly root: HTMLElement;
  /** `nowMs` is play time (the tag holds a change for a second); it defaults to the page clock. */
  update(state: HudState, nowMs?: number): void;
  show(banner: BannerSpec): void;
  hide(id: number): void;
  /** Take every banner down at once (a disqualification says nothing else). */
  clear(): void;
  /** The pause menu is up: banners hold still (the director holds their clock). */
  pause(): void;
  resume(): void;
  setVisible(visible: boolean): void;
  /** New race: forget the tag held from the last one. */
  reset(): void;
}

const ACTION_LABEL: Record<HudState['action'], string> = {
  attack: 'BOOST',
  argue: 'ARGUE',
  none: '—',
};
const LEGS_WORD: Record<HudState['legsState'], string> = {
  cruising: 'IN THE WIND',
  drafting: 'DRAFT',
  pushing: 'PUSHING',
  easing: 'EASING',
  empty: 'EMPTY',
};
const NO_TAG: Held<StateKey> = { shown: null, pending: null, since: 0 };

/** One row of boost pips (alight, in hand, empty) and the stack count. */
function createPips() {
  const pips = el('div', 'hud-pips');
  const stack = el('b', 'hud-stack');
  return {
    pips,
    stack,
    set(boosts: number, slots: number, burning: number): void {
      // Burning boosts sit at the head of the row, alight; then what is in hand; then empty slots.
      pips.replaceChildren(
        ...Array.from({ length: slots }, (_, i) =>
          el('u', i < burning ? 'lit' : i < burning + boosts ? '' : 'spent'),
        ),
      );
      stack.textContent = burning > 1 ? `×${burning}` : '';
    },
  };
}

/**
 * The in-race display. Top left, one plate for you: place, where you are in the race, the Legs
 * bar (stamina: pushing spends it, it comes back by itself) and the boosts with the key that
 * fires them. On a phone the boosts sit above the thumb button instead, as a plate of their
 * own. Feedback arrives as banners, which the callout director puts up and takes down.
 */
export function createHud(): Hud {
  const place = el('b');
  const of = el('span');
  const clock = el('span');
  const penalty = el('small', 'hud-penalty');
  const tag = el('span', 'hud-tag');
  const fill = el('i');
  const legsState = el('span', 'hud-legs-state');
  const chase = el('span', 'hud-chase');
  chase.hidden = true;
  const bar = el('div', 'hud-bar', fill);
  const row = createPips();
  const padRow = createPips();
  const hintKey = el('kbd', '', 'SPACE');
  const hintLabel = el('span');
  const hint = el('div', 'hud-hint', hintKey, hintLabel);
  const boosts = el(
    'div',
    'hud-boosts',
    el('span', 'hud-boosts-title', 'BOOSTS'),
    row.pips,
    row.stack,
    hint,
  );
  const pad = el('div', 'plate hud-pad', padRow.pips, padRow.stack);
  const banners = new Map<number, HTMLElement>();
  const popups = el('div', 'popups');
  popups.setAttribute('aria-live', 'polite');

  const you = el(
    'div',
    'plate hud-you',
    el('div', 'hud-top', el('div', 'hud-place', place, of), el('div', 'hud-flags', tag, penalty)),
    el(
      'div',
      'hud-legs',
      el('div', 'hud-legs-label', el('span', '', 'LEGS'), chase, legsState),
      bar,
    ),
    boosts,
  );
  const root = el('div', 'hud-layer', you, pad, el('div', 'hud-clock', clock), popups);

  // Only touch the DOM when a displayed value actually changes.
  const last = {
    place: '',
    of: '',
    clock: '',
    penalty: '',
    fill: '',
    bar: '',
    legs: '',
    tag: '',
    chase: '',
    pips: '',
    hint: '',
  };
  const set = (key: keyof typeof last, value: string, apply: (v: string) => void): void => {
    if (last[key] === value) return;
    last[key] = value;
    apply(value);
  };
  let held = NO_TAG;

  return {
    root,
    update(state, nowMs = performance.now()) {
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
      set('legs', state.legsState, (v) => {
        legsState.textContent = LEGS_WORD[state.legsState];
        legsState.className = `hud-legs-state ${v}`;
      });
      held = holdKey(held, stateKey(state.situation), nowMs);
      const shown = held.shown ?? 'solo';
      set('tag', shown, (v) => {
        const view = stateView(v as StateKey);
        tag.textContent = view.text;
        tag.className = `hud-tag ${view.tone}`.trim();
      });
      // The catch-up help only reads as a help to a rider who is off the back.
      const chased = shown === 'back' ? chaseText(state.situation.chase) : '';
      set('chase', chased, (v) => {
        chase.textContent = v;
        chase.hidden = v === '';
      });
      set('pips', `${state.boosts}/${state.boostSlots}/${state.stack}`, () => {
        row.set(state.boosts, state.boostSlots, state.stack);
        padRow.set(state.boosts, state.boostSlots, state.stack);
      });
      set('hint', state.action, () => {
        hintLabel.textContent = ACTION_LABEL[state.action];
        hint.classList.toggle('off', state.action === 'none');
      });
    },
    show({ id, text, size, tone = 'good', accent }) {
      const node = el('div', `popup ${size} ${tone === 'good' ? '' : tone}`.trim(), text);
      if (accent) node.style.setProperty('--kit', accent);
      banners.set(id, node);
      popups.append(node);
    },
    hide(id) {
      banners.get(id)?.remove();
      banners.delete(id);
    },
    clear() {
      banners.clear();
      popups.replaceChildren();
    },
    pause() {
      root.classList.add('paused');
    },
    resume() {
      root.classList.remove('paused');
    },
    setVisible(visible) {
      root.hidden = !visible;
    },
    reset() {
      held = NO_TAG;
    },
  };
}
