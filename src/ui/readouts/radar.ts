/** Bunch radar: the race read from above. You are fixed; everyone else sits at their time gap. */
import type { NeighbourGap, Situation } from '../../game/situation';
import { el } from '../dom';
import {
  chaseText,
  chipView,
  gapToX,
  layoutRadar,
  stateKey,
  stateView,
  TICKS,
  YOU_AT,
  type ChipSpot,
  type LayoutOptions,
} from './bunch';
import {
  attrSetter,
  flagSetter,
  hiddenSetter,
  keyedText,
  numVarSetter,
  pinSetter,
  textSetter,
} from './cache';
import { gapKey } from './format';
import { holdKey, type Held } from './hold';
import { motoIcon } from './icons';

export interface Radar {
  readonly root: HTMLElement;
  update(situation: Situation, riders: NonNullable<LayoutOptions['riders']>, nowMs: number): void;
  reset(): void;
  /** Stops watching the lane's size. The layer is otherwise meant to live as long as the page. */
  dispose(): void;
}

type Trend = NeighbourGap['trend'];
const TREND_INDEX: Readonly<Record<Trend, number>> = { closing: 0, opening: 1, steady: 2 };
const NOTHING: Held<string> = { shown: null, pending: null, since: 0 };
const NO_TREND: Held<Trend> = { shown: null, pending: null, since: 0 };
/** A chip's trend must hold this long before it changes, so it cannot flicker. */
const TREND_HOLD_MS = 500;

/** Until the lane has been measured (once, by a ResizeObserver) assume these CSS sizes. */
const DEFAULT_LANE_PX = 300;
const DEFAULT_SIZES = { pitch: 12, chip: 58, moto: 46, box: 16, tick: 14, you: 28 } as const;

function createChip(side: 'ahead' | 'behind') {
  const text = el('b', 'wr-chip-text');
  const arrow = el('i', 'wr-chip-arrow');
  const box = el('span', 'wr-chip-box', text, arrow);
  const root = el('span', `wr-pin wr-chip wr-chip-${side}`, box);
  const setText = textSetter(text);
  const setArrow = textSetter(arrow);
  const setTrend = attrSetter(root, 'data-trend');
  const setAbove = flagSetter(root, 'wr-above');
  const pin = pinSetter(root);
  const hide = hiddenSetter(root);
  let held = NO_TREND;
  let lastKey = Number.NaN;
  let primed = false;
  const clear = (): void => {
    held = NO_TREND;
    primed = false;
    hide(true);
  };
  return {
    root,
    set(n: NeighbourGap | null, spot: ChipSpot | null, nowMs: number): void {
      if (n === null || spot === null || !Number.isFinite(n.seconds)) {
        clear();
        return;
      }
      held = holdKey(held, n.trend, nowMs, TREND_HOLD_MS);
      const shown = held.shown ?? n.trend;
      hide(false);
      setAbove(spot.above);
      pin(spot.x, 0);
      const key = gapKey(n.seconds) * 4 + TREND_INDEX[shown];
      if (primed && Object.is(key, lastKey)) return;
      primed = true;
      lastKey = key;
      const view = chipView({ ...n, trend: shown });
      if (!view) return;
      setText(view.text);
      setArrow(view.arrow);
      setTrend(view.trend);
    },
    clear,
  };
}

function createDot(colour: string, isYou: boolean) {
  const body = el('i', 'wr-rdot-body');
  body.style.backgroundColor = colour;
  const root = el('span', isYou ? 'wr-pin wr-rdot wr-you' : 'wr-pin wr-rdot', body);
  return {
    root,
    pin: pinSetter(root),
    hide: hiddenSetter(root),
    k: numVarSetter(root, '--k'),
    rivet: flagSetter(root, 'wr-rivet'),
    windUp: flagSetter(root, 'wr-windup'),
  };
}

function createCount() {
  const text = el('b', 'wr-count-text');
  const root = el('span', 'wr-pin wr-count', text);
  return {
    root,
    pin: pinSetter(root),
    hide: hiddenSetter(root),
    k: numVarSetter(root, '--k'),
    size: keyedText(
      text,
      (n: number) => n,
      (n) => `×${n}`,
    ),
  };
}

export function createRadar(kits: readonly string[]): Radar {
  const state = el('span', 'wr-state');
  const chase = el('span', 'wr-chase');
  const youLabel = el('span', 'wr-youlabel', 'YOU');
  youLabel.style.left = `${YOU_AT}%`;

  const ticks = TICKS.map((t) => {
    const label = el('b', 'wr-tick-label', `${Math.abs(t)}s`);
    const tick = el('span', 'wr-tick', el('i', 'wr-tick-line'), label);
    tick.style.left = `${gapToX(t)}%`;
    return { root: tick, hide: hiddenSetter(label) };
  });
  const counts = kits.map(createCount);
  const chips = { ahead: createChip('ahead'), behind: createChip('behind') };
  const dots = kits.map((colour, kit) => createDot(colour, kit === 0));

  const motoCap = el('i', 'wr-cap');
  const moto = el(
    'span',
    'wr-pin wr-moto',
    el('span', 'wr-moto-box', motoCap, motoIcon(), el('b', 'wr-moto-label', 'REF')),
  );

  const lane = el(
    'div',
    'wr-rlane',
    ...ticks.map((t) => t.root),
    youLabel,
    ...counts.map((c) => c.root),
    chips.ahead.root,
    chips.behind.root,
    // You are drawn after the rivals, and the ref after everyone.
    ...dots.slice(1).map((d) => d.root),
    ...dots.slice(0, 1).map((d) => d.root),
    moto,
  );
  const root = el('div', 'wr-radar', el('div', 'wr-cell wr-cell-l', state, chase), lane);

  const setState = textSetter(state);
  const setHot = flagSetter(state, 'wr-hot');
  const setGold = flagSetter(state, 'wr-gold');
  const hideChase = hiddenSetter(chase);
  const setChase = keyedText(chase, (c: number) => Math.round((c - 1) * 100), chaseText);
  const hideYou = hiddenSetter(youLabel);
  const pinMoto = pinSetter(moto);
  const setWatching = flagSetter(moto, 'wr-watching');
  const setFlip = flagSetter(moto, 'wr-flip');
  const seen = new Uint8Array(dots.length);

  // Sizes in percent of the lane. They change only when the lane is measured, which is a
  // ResizeObserver callback, never `update`.
  let sizes = {
    pitch: 0,
    chipW: 0,
    motoW: 0,
    motoBox: 0,
    tickW: 0,
    youW: 0,
    motoBelow: false,
  };
  const setSizes = (
    lanePx: number,
    px: Record<keyof typeof DEFAULT_SIZES, number>,
    below: boolean,
  ): void => {
    const pct = (n: number): number => (n / lanePx) * 100;
    sizes = {
      pitch: pct(px.pitch),
      chipW: pct(px.chip),
      motoW: pct(px.moto),
      motoBox: pct(px.box),
      tickW: pct(px.tick),
      youW: pct(px.you),
      motoBelow: below,
    };
  };
  setSizes(DEFAULT_LANE_PX, DEFAULT_SIZES, false);

  let observer: ResizeObserver | undefined;
  if (typeof ResizeObserver !== 'undefined') {
    observer = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width ?? 0;
      if (!(width > 0)) return;
      const css = getComputedStyle(root);
      const num = (name: string, fallback: number): number => {
        const v = parseFloat(css.getPropertyValue(name));
        return v > 0 ? v : fallback;
      };
      setSizes(
        width,
        {
          pitch: num('--wr-pitch', DEFAULT_SIZES.pitch),
          chip: num('--wr-chip-w', DEFAULT_SIZES.chip),
          moto: num('--wr-moto-w', DEFAULT_SIZES.moto),
          box: num('--wr-moto-box', DEFAULT_SIZES.box),
          tick: DEFAULT_SIZES.tick,
          you: DEFAULT_SIZES.you,
        },
        css.getPropertyValue('--wr-moto-below').trim() === '1',
      );
    });
    observer.observe(lane);
  }

  let held = NOTHING;
  let shownKey: string | null = null;

  return {
    root,
    update(situation, riders, nowMs) {
      held = holdKey(held, stateKey(situation), nowMs);
      if (held.shown !== null && held.shown !== shownKey) {
        shownKey = held.shown;
        const view = stateView(held.shown);
        setState(view.text);
        setHot(view.tone === 'hot');
        setGold(view.tone === 'gold');
      }
      setChase(situation.chase);
      hideChase(shownKey !== 'back' || !(situation.chase > 1));

      const layout = layoutRadar(situation.groups, {
        ...sizes,
        motoGap: situation.moto.gap,
        riders,
        chips: {
          ahead: situation.ahead !== null,
          behind: situation.behind !== null,
        },
      });

      seen.fill(0);
      for (const d of layout.dots) {
        const dot = dots[d.kit];
        if (!dot) continue;
        seen[d.kit] = 1;
        dot.hide(false);
        dot.pin(d.x, 0);
        dot.k(d.k);
        dot.rivet(d.rivet);
        dot.windUp(d.windUp);
      }
      dots.forEach((dot, kit) => {
        if (!seen[kit]) dot.hide(true);
      });

      counts.forEach((count, i) => {
        const g = layout.groups[i];
        const show = g !== undefined && !g.own && g.size >= 2;
        count.hide(!show);
        if (!g || !show) return;
        count.pin(g.x, 0);
        count.k(g.k);
        count.size(g.size);
      });

      chips.ahead.set(situation.ahead, layout.chipAhead, nowMs);
      chips.behind.set(situation.behind, layout.chipBehind, nowMs);

      pinMoto(layout.motoX, 0);
      // Near the far end the REF label goes on the other side of the box.
      setFlip(layout.motoX > 65);
      setWatching(situation.moto.watching);
      ticks.forEach((tick, i) => tick.hide(layout.tickHidden[i] === true));
      hideYou(layout.youHidden);
    },
    reset() {
      held = NOTHING;
      shownKey = null;
      setWatching(false);
      chips.ahead.clear();
      chips.behind.clear();
      for (const dot of dots) dot.windUp(false);
    },
    dispose() {
      observer?.disconnect();
    },
  };
}
