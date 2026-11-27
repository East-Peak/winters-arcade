/**
 * Bunch radar: the race read from above, as a vertical lane at the right edge with the front
 * of the race up. You are fixed; everyone else sits at their time gap.
 */
import type { NeighbourGap, PlayerGaps, Situation } from '../../game/situation';
import { el } from '../dom';
import {
  chaseLines,
  chipView,
  gapToY,
  layoutRadar,
  stateKey,
  stateView,
  TICKS,
  YOU_Y,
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
  update(
    situation: Situation,
    riders: NonNullable<LayoutOptions['riders']>,
    nowMs: number,
    you?: PlayerGaps,
  ): void;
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
const DEFAULT_LANE_PX = 400;
const DEFAULT_SIZES = { pitch: 12, chip: 18, box: 9, tick: 12, count: 12 } as const;

function createChip(side: 'ahead' | 'behind') {
  const text = el('b', 'wr-chip-text');
  const arrow = el('i', 'wr-chip-arrow');
  const box = el('span', 'wr-chip-box', text, arrow);
  const root = el('span', `wr-pin wr-chip wr-chip-${side}`, box);
  const setText = textSetter(text);
  const setArrow = textSetter(arrow);
  const setTrend = attrSetter(root, 'data-trend');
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
      pin(0, spot.y);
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
    c: numVarSetter(root, '--c'),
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

/** A header of up to two short lines, set once per change and never truncated. */
function createLines(className: string) {
  const lines = [el('span', 'wr-line'), el('span', 'wr-line')] as const;
  const root = el('div', className, ...lines);
  const text = lines.map((line) => textSetter(line));
  const hide = lines.map((line) => hiddenSetter(line));
  return {
    root,
    set(next: readonly string[]): void {
      lines.forEach((_, i) => {
        text[i]?.(next[i] ?? '');
        hide[i]?.(next[i] === undefined);
      });
    },
  };
}

export function createRadar(kits: readonly string[]): Radar {
  const state = createLines('wr-state');
  const chase = createLines('wr-chase');
  const youLabel = el('span', 'wr-youlabel', 'YOU');
  youLabel.style.top = `${YOU_Y}%`;

  const ticks = TICKS.map((t) => {
    const label = el('b', 'wr-tick-label', `${Math.abs(t)}s`);
    const tick = el('span', 'wr-tick', el('i', 'wr-tick-line'), label);
    tick.style.top = `${gapToY(t)}%`;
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
    'plate wr-rlane',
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
  const root = el('div', 'wr-radar', el('div', 'wr-head', state.root, chase.root), lane);

  const setHot = flagSetter(state.root, 'wr-hot');
  const setGold = flagSetter(state.root, 'wr-gold');
  const hideChase = hiddenSetter(chase.root);
  const pinMoto = pinSetter(moto);
  const setWatching = flagSetter(moto, 'wr-watching');
  const seen = new Uint8Array(dots.length);

  // Sizes along the lane in percent of its height. They change only when the lane is
  // measured, which is a ResizeObserver callback, never `update`.
  let sizes = { pitch: 0, chipH: 0, motoBox: 0, tickH: 0, countH: 0 };
  const setSizes = (heightPx: number, px: Record<keyof typeof DEFAULT_SIZES, number>): void => {
    const pct = (n: number): number => (n / heightPx) * 100;
    sizes = {
      pitch: pct(px.pitch),
      chipH: pct(px.chip),
      motoBox: pct(px.box),
      tickH: pct(px.tick),
      countH: pct(px.count),
    };
  };
  setSizes(DEFAULT_LANE_PX, DEFAULT_SIZES);

  let observer: ResizeObserver | undefined;
  if (typeof ResizeObserver !== 'undefined') {
    observer = new ResizeObserver((entries) => {
      const height = entries[0]?.contentRect.height ?? 0;
      if (!(height > 0)) return;
      const css = getComputedStyle(root);
      const num = (name: string, fallback: number): number => {
        const v = parseFloat(css.getPropertyValue(name));
        return v > 0 ? v : fallback;
      };
      setSizes(height, {
        pitch: num('--wr-pitch', DEFAULT_SIZES.pitch),
        chip: num('--wr-chip-h', DEFAULT_SIZES.chip),
        box: num('--wr-moto-box', DEFAULT_SIZES.box),
        tick: DEFAULT_SIZES.tick,
        count: DEFAULT_SIZES.count,
      });
    });
    observer.observe(lane);
  }

  let held = NOTHING;
  let shownKey: string | null = null;
  const chaseKey = (c: number): number => Math.round((c - 1) * 100);
  let lastChase = Number.NaN;

  return {
    root,
    update(situation, riders, nowMs, you) {
      const ahead = you ? you.ahead : situation.ahead;
      const behind = you ? you.behind : situation.behind;
      held = holdKey(held, stateKey(situation), nowMs);
      if (held.shown !== null && held.shown !== shownKey) {
        shownKey = held.shown;
        const view = stateView(held.shown);
        state.set(view.lines);
        setHot(view.tone === 'hot');
        setGold(view.tone === 'gold');
      }
      const key = chaseKey(situation.chase);
      if (!Object.is(key, lastChase)) {
        lastChase = key;
        chase.set(chaseLines(situation.chase));
      }
      hideChase(shownKey !== 'back' || !(situation.chase > 1));

      const layout = layoutRadar(situation.groups, {
        ...sizes,
        motoGap: situation.moto.gap,
        riders,
        chips: {
          ahead: ahead !== null,
          behind: behind !== null,
        },
      });

      seen.fill(0);
      for (const d of layout.dots) {
        const dot = dots[d.kit];
        if (!dot) continue;
        seen[d.kit] = 1;
        dot.hide(false);
        dot.pin(0, d.y);
        dot.k(d.k);
        dot.c(d.c);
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
        count.pin(0, g.y);
        count.k(g.k);
        count.size(g.size);
      });

      chips.ahead.set(ahead, layout.chipAhead, nowMs);
      chips.behind.set(behind, layout.chipBehind, nowMs);

      pinMoto(0, layout.motoY);
      setWatching(situation.moto.watching);
      ticks.forEach((tick, i) => tick.hide(layout.tickHidden[i] === true));
    },
    reset() {
      held = NOTHING;
      shownKey = null;
      lastChase = Number.NaN;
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
