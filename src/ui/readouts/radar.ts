/** Bunch radar: the race read from above. You are fixed; everyone else sits at their time gap. */
import type { NeighbourGap, Situation } from '../../game/situation';
import { el } from '../dom';
import { chaseText, chipView, gapToX, layoutRadar, stateKey, stateView, YOU_AT } from './bunch';
import { flagSetter, hiddenSetter, keyedText, pinSetter, attrSetter, textSetter } from './cache';
import { gapKey } from './format';
import { holdKey, type Held } from './hold';
import { motoIcon } from './icons';

export interface Radar {
  readonly root: HTMLElement;
  update(situation: Situation, nowMs: number): void;
  reset(): void;
}

const TREND_INDEX = { closing: 0, opening: 1, steady: 2 } as const;
const NOTHING: Held<string> = { shown: null, pending: null, since: 0 };

/** Ticks at ±1 s and ±5 s, labelled tiny. */
const TICKS = [-5, -1, 1, 5] as const;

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
  let lastKey = Number.NaN;
  let primed = false;
  return {
    root,
    set(n: NeighbourGap | null, mid: number | null) {
      hide(n === null || mid === null);
      if (n === null || mid === null) return;
      pin(mid, 0);
      const key = gapKey(n.seconds) * 4 + TREND_INDEX[n.trend];
      if (primed && Object.is(key, lastKey)) return;
      primed = true;
      lastKey = key;
      const view = chipView(n, side);
      if (!view) return;
      setText(view.text);
      setArrow(view.arrow);
      setTrend(view.trend);
    },
  };
}

export function createRadar(kits: readonly string[]): Radar {
  const state = el('span', 'wr-state');
  const chase = el('span', 'wr-chase');
  const youLabel = el('span', 'wr-youlabel', 'YOU');
  youLabel.style.left = `${YOU_AT}%`;

  const ticks = TICKS.map((t) => {
    const tick = el(
      'span',
      'wr-tick',
      el('i', 'wr-tick-line'),
      el('b', 'wr-tick-label', `${Math.abs(t)}s`),
    );
    tick.style.left = `${gapToX(t)}%`;
    return tick;
  });

  const counts = kits.map(() => {
    const text = el('b', 'wr-count-text');
    return { root: el('span', 'wr-pin wr-count', text), text };
  });
  const chips = { ahead: createChip('ahead'), behind: createChip('behind') };

  const dots = kits.map((colour, kit) => {
    const body = el('i', 'wr-rdot-body');
    body.style.backgroundColor = colour;
    return el('span', kit === 0 ? 'wr-pin wr-rdot wr-you' : 'wr-pin wr-rdot', body);
  });

  const motoCap = el('i', 'wr-cap');
  const moto = el(
    'span',
    'wr-pin wr-moto',
    el('span', 'wr-moto-box', motoCap, motoIcon(), el('b', 'wr-moto-label', 'REF')),
  );

  const lane = el(
    'div',
    'wr-rlane',
    ...ticks,
    youLabel,
    ...counts.map((c) => c.root),
    chips.ahead.root,
    chips.behind.root,
    // You are drawn after the rivals, and the ref after everyone.
    ...dots.slice(1),
    ...dots.slice(0, 1),
    moto,
  );
  const root = el('div', 'wr-radar', el('div', 'wr-cell wr-cell-l', state, chase), lane);

  // Per-element write-on-change setters.
  const setState = textSetter(state);
  const setHot = flagSetter(state, 'wr-hot');
  const setGold = flagSetter(state, 'wr-gold');
  const hideChase = hiddenSetter(chase);
  const setChase = keyedText(chase, (c: number) => Math.round((c - 1) * 100), chaseText);
  const pins = dots.map(pinSetter);
  const hides = dots.map(hiddenSetter);
  const dotK = dots.map(() => '');
  const dotRivet = dots.map((d) => flagSetter(d, 'wr-rivet'));
  const dotWind = dots.map((d) => flagSetter(d, 'wr-windup'));
  const countPins = counts.map((c) => pinSetter(c.root));
  const countHides = counts.map((c) => hiddenSetter(c.root));
  const countText = counts.map((c) =>
    keyedText(
      c.text,
      (n: number) => n,
      (n) => `×${n}`,
    ),
  );
  const countK = counts.map(() => '');
  const pinMoto = pinSetter(moto);
  const setWatching = flagSetter(moto, 'wr-watching');
  const seen = new Uint8Array(dots.length);

  let held = NOTHING;
  let shownKey: string | null = null;

  const setK = (node: HTMLElement, cache: string[], i: number, k: number): void => {
    const next = String(k);
    if (cache[i] === next) return;
    cache[i] = next;
    node.style.setProperty('--k', next);
  };

  return {
    root,
    update(situation, nowMs) {
      held = holdKey(held, stateKey(situation), nowMs);
      if (held.shown !== shownKey && held.shown !== null) {
        shownKey = held.shown;
        const view = stateView(held.shown);
        setState(view.text);
        setHot(view.tone === 'hot');
        setGold(view.tone === 'gold');
      }
      const back = shownKey === 'back';
      setChase(situation.chase);
      hideChase(!back || !(situation.chase > 1));

      const layout = layoutRadar(situation.groups);
      seen.fill(0);
      for (const d of layout.dots) {
        const pin = pins[d.kit];
        const hide = hides[d.kit];
        if (!pin || !hide) continue;
        seen[d.kit] = 1;
        hide(false);
        pin(d.x, 0);
        setK(dots[d.kit] as HTMLElement, dotK, d.kit, d.k);
        (dotRivet[d.kit] as (on: boolean) => void)(d.rivet);
        (dotWind[d.kit] as (on: boolean) => void)(d.windUp);
      }
      hides.forEach((hide, kit) => {
        if (!seen[kit]) hide(true);
      });

      layout.groups.forEach((g, i) => {
        const show = !g.own && g.size >= 2 && i < counts.length;
        (countHides[i] as (h: boolean) => void)(!show);
        if (!show) return;
        (countPins[i] as (x: number, y: number) => void)(g.x, 0);
        setK(counts[i]!.root, countK, i, g.k);
        (countText[i] as (n: number) => void)(g.size);
      });
      // Groups beyond what was placed this frame stay hidden.
      for (let i = layout.groups.length; i < counts.length; i++)
        (countHides[i] as (h: boolean) => void)(true);

      chips.ahead.set(situation.ahead, layout.aheadMid);
      chips.behind.set(situation.behind, layout.behindMid);

      pinMoto(gapToX(situation.moto.gap), 0);
      setWatching(situation.moto.watching);
    },
    reset() {
      held = NOTHING;
      shownKey = null;
      setWatching(false);
      chips.ahead.set(null, null);
      chips.behind.set(null, null);
      dotWind.forEach((set) => set(false));
    },
  };
}
