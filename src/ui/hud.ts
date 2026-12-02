import type { Situation } from '../game/situation';
import type { ContextAction } from '../game/types';
import { el } from './dom';
import { holdKey, type Held } from './readouts/hold';
import { chaseText, stateKey, stateView, type StateKey } from './readouts/tag';

/** What the you panel reads of the race: the tag (where you are) and the chase assist. */
export type HudSituation = Pick<Situation, 'groups' | 'ahead' | 'away' | 'offTheBack' | 'chase'>;

export interface HudState {
  place: number;
  riders: number;
  penaltySeconds: number;
  legs: number;
  /** What the Legs are doing right now. */
  legsState: 'cruising' | 'drafting' | 'pushing' | 'easing' | 'empty';
  /** The wind the rider is in with no shelter: the word for IN THE WIND to say instead; null in calm air. */
  windWord?: 'HEADWIND' | 'TAILWIND' | 'CROSSWIND' | null;
  /** Boosts in hand, and the most that can be carried. */
  boosts: number;
  boostSlots: number;
  /** Boosts alight at once: 0 when not boosting. */
  stack: number;
  /** The burning boost's time left as 0..1 of its own length: 1 at light-up, 0 when it ends or none burns. */
  boostLeft: number;
  /** The boost is in its last second: its bar blinks. */
  boostEnding: boolean;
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
/** The word for what the Legs are doing; in the wind, out of shelter, it says which wind. */
function legsWord(state: HudState): string {
  if (state.legsState === 'cruising' && state.windWord) return state.windWord;
  return LEGS_WORD[state.legsState];
}
const NO_TAG: Held<StateKey> = { shown: null, pending: null, since: 0 };

/** One row of boost pips (alight, in hand, empty) and the stack count. */
function createPips() {
  const pips = el('div', 'hud-pips');
  const stack = el('b', 'hud-stack');
  // The time-left bar sits under the pips and is as wide as the row; it always takes its height.
  const left = el('i', 'hud-boostleft');
  const cell = el('div', 'hud-pipcell', pips, left);
  return {
    cell,
    stack,
    /** Shows the bar at `percent` (a whole number; 0 hides it), blinking when `ending`. */
    setLeft(percent: number, ending: boolean): void {
      left.style.transform = `scaleX(${percent / 100})`;
      left.classList.toggle('burning', percent > 0);
      left.classList.toggle('ending', percent > 0 && ending);
    },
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

/** One Legs readout: the label, the chase word, what the Legs are doing, and the bar. */
function createLegs() {
  const fill = el('i');
  const state = el('span', 'hud-legs-state');
  const chase = el('span', 'hud-chase');
  chase.hidden = true;
  const bar = el('div', 'hud-bar', fill);
  const root = el(
    'div',
    'hud-legs',
    el('div', 'hud-legs-label', el('span', '', 'LEGS'), chase, state),
    bar,
  );
  return { root, fill, state, chase, bar };
}

/**
 * The in-race display. On top of the race ladder, the you plate: place and where you are in the
 * race (the ladder's headline). Under the
 * course strip, on the line from your eyes to the road, the effort plate: the Legs bar (stamina:
 * pushing spends it, it comes back by itself) and the boosts with the key that fires them. A
 * phone has no room under the strip: there the you plate keeps a Legs bar of its own and the
 * boosts sit above the thumb button, as a plate of their own. Feedback arrives as banners,
 * which the callout director puts up and takes down.
 */
export function createHud(): Hud {
  const place = el('b');
  const of = el('span');
  const penalty = el('small', 'hud-penalty');
  const tag = el('span', 'hud-tag');
  // Two views of the same Legs: in the you plate (phones) and on the effort plate (desktop).
  const legs = [createLegs(), createLegs()] as const;
  const row = createPips();
  const padRow = createPips();
  const hintKey = el('kbd', '', 'SPACE');
  const hintLabel = el('span');
  const hint = el('div', 'hud-hint', hintKey, hintLabel);
  const boosts = el('div', 'hud-boosts', row.cell, row.stack, hint);
  const pad = el('div', 'plate hud-pad', padRow.cell, padRow.stack);
  const banners = new Map<number, HTMLElement>();
  const popups = el('div', 'popups');
  popups.setAttribute('aria-live', 'polite');

  const you = el(
    'div',
    'plate hud-you',
    el('div', 'hud-top', el('div', 'hud-place', place, of), el('div', 'hud-flags', tag, penalty)),
    legs[0].root,
  );
  const effort = el('div', 'plate hud-effort', legs[1].root, boosts);
  const root = el('div', 'hud-layer', you, effort, pad, popups);

  // Only touch the DOM when a displayed value actually changes.
  const last = {
    place: '',
    of: '',
    penalty: '',
    fill: '',
    bar: '',
    legs: '',
    tag: '',
    chase: '',
    pips: '',
    left: '',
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
      set(
        'penalty',
        state.penaltySeconds > 0 ? `+${state.penaltySeconds} SEC` : '',
        (v) => (penalty.textContent = v),
      );
      set('fill', `${Math.round(Math.min(1, Math.max(0, state.legs)) * 100)}%`, (v) =>
        legs.forEach((l) => (l.fill.style.width = v)),
      );
      set('bar', state.legsState, (v) => legs.forEach((l) => (l.bar.className = `hud-bar ${v}`)));
      set('legs', `${state.legsState}/${state.windWord ?? ''}`, () =>
        legs.forEach((l) => {
          l.state.textContent = legsWord(state);
          l.state.className = `hud-legs-state ${state.legsState}`;
        }),
      );
      held = holdKey(held, stateKey(state.situation), nowMs);
      const shown = held.shown ?? 'solo';
      set('tag', shown, (v) => {
        const view = stateView(v as StateKey);
        tag.textContent = view.text;
        tag.className = `hud-tag ${view.tone}`.trim();
      });
      // The catch-up help only reads as a help to a rider who is off the back.
      const chased = shown === 'back' ? chaseText(state.situation.chase) : '';
      set('chase', chased, (v) =>
        legs.forEach((l) => {
          l.chase.textContent = v;
          l.chase.hidden = v === '';
        }),
      );
      set('pips', `${state.boosts}/${state.boostSlots}/${state.stack}`, () => {
        row.set(state.boosts, state.boostSlots, state.stack);
        padRow.set(state.boosts, state.boostSlots, state.stack);
      });
      const percent = Math.round(Math.min(1, Math.max(0, state.boostLeft)) * 100);
      set('left', `${percent}/${state.boostEnding}`, () => {
        row.setLeft(percent, state.boostEnding);
        padRow.setLeft(percent, state.boostEnding);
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
