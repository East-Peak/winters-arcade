/**
 * The race ladder: the race read from above, as a vertical road down the right edge with the
 * front of the race up. You are fixed; everyone else sits at their time gap. Dots always sit at
 * the truthful height. The labels beside them say who and how far, and may slide along the
 * lane to stay readable (see ladder.ts), with a leader line back to the dot when they do.
 */
import type { RiderReadout } from '../../game/readout';
import type { Situation } from '../../game/situation';
import { el } from '../dom';
import { AHEAD_ROOM, BEHIND_ROOM, gapToY, layoutRadar, riderGap, YOU_Y } from './bunch';
import { attrSetter, flagSetter, hiddenSetter, numVarSetter, pinSetter, textSetter } from './cache';
import { motoIcon } from './icons';
import {
  ladderEntries,
  layoutLabels,
  phoneEntries,
  trendTone,
  type LabelInput,
  type LabelOut,
  type LadderEntry,
} from './ladder';
import { createGapHistory } from './trend';
import { createZoom, ticksFor } from './zoom';

/** The one line about the move under THE RACE: its words and what kind of thing it says. */
export interface Tactic {
  readonly kind: string;
  readonly text: string;
}

export interface Radar {
  readonly root: HTMLElement;
  update(
    situation: Situation,
    riders: readonly RiderReadout[],
    time: number,
    tactic?: Tactic | null,
    wordlessRef?: boolean,
  ): void;
  reset(): void;
  /** Stops watching the lane's size. The layer is otherwise meant to live as long as the page. */
  dispose(): void;
}

/** A label moved this far from its dot gets a leader line. */
const LEADER_PX = 8;

/** Until the lane has been measured (once, by a ResizeObserver) assume these CSS sizes. */
const MAX_TICKS = 5;
const DEFAULT_LANE_PX = 400;
const DEFAULT_SIZES = { pitch: 12, box: 9, line: 18, pad: 2, lines: 2 } as const;

/** Sets `top` in percent, writing only when it moves a tenth. */
function topSetter(node: HTMLElement): (pct: number) => void {
  let last = Number.NaN;
  return (pct) => {
    const q = Math.round(pct * 10) / 10;
    if (q === last) return;
    last = q;
    node.style.top = `${q}%`;
  };
}

function createDot(colour: string, isYou: boolean, trim?: string) {
  const body = el('i', 'wr-rdot-body');
  body.style.backgroundColor = colour;
  // The trim is the lower part of the dot, so two allies in one jersey color still look two riders.
  if (trim) body.style.backgroundImage = `linear-gradient(to bottom, transparent 55%, ${trim} 55%)`;
  const root = el('span', isYou ? 'wr-pin wr-rdot wr-you' : 'wr-pin wr-rdot', body);
  return {
    root,
    pin: pinSetter(root),
    hide: hiddenSetter(root),
    rivet: flagSetter(root, 'wr-rivet'),
    windUp: flagSetter(root, 'wr-windup'),
    lone: flagSetter(root, 'wr-lone'),
  };
}

/** The status line about the move: always there on a course with tactics (so the road does not jump), blank when there is none. */
function createTacticLine() {
  const root = el('div', 'wr-tactic');
  const setText = textSetter(root);
  const setKind = attrSetter(root, 'data-kind');
  return {
    root,
    set(tactic: Tactic | null | undefined): void {
      setText(tactic?.text ?? '');
      setKind(tactic?.kind ?? '');
    },
  };
}

/** The pill drawn around a group of two or more: its dots sit inside it. */
function createPill() {
  const root = el('span', 'wr-pin wr-pill', el('i', 'wr-pill-body'));
  return {
    root,
    pin: pinSetter(root),
    hide: hiddenSetter(root),
    k: numVarSetter(root, '--k'),
    span: numVarSetter(root, '--span'),
  };
}

function createLabel() {
  const leader = el('i', 'wr-leader');
  const title = el('b', 'wr-label-title');
  const gap = el('span', 'wr-label-gap');
  // The trend is an arrow and a word, so a phone can keep the arrow and drop the word.
  const arrow = el('i', 'wr-arrow');
  const word = el('span', 'wr-word');
  const trend = el('small', 'wr-label-trend', arrow, ' ', word);
  const root = el('span', 'wr-label', leader, title, ' ', gap, ' ', trend);
  const setTitle = textSetter(title);
  const setGap = textSetter(gap);
  const setArrow = textSetter(arrow);
  const setWord = textSetter(word);
  const hideTrend = hiddenSetter(trend);
  const setKind = attrSetter(root, 'data-kind');
  const setMode = attrSetter(root, 'data-mode');
  const setTone = attrSetter(root, 'data-tone');
  const hide = hiddenSetter(root);
  const hideLeader = hiddenSetter(leader);
  let lastTop = Number.NaN;
  let lastLeader = '';
  return {
    root,
    set(entry: LadderEntry, out: LabelOut, anchor: number): void {
      if (out.mode === 'none') return hide(true);
      hide(false);
      setKind(entry.kind);
      setMode(out.mode);
      setTone(trendTone(entry.trend));
      setTitle(entry.title);
      setGap(entry.gap);
      const said = entry.kind === 'you' ? ` ${entry.sub}` : entry.trend;
      setArrow(said.slice(0, 1) === ' ' ? '' : said.slice(0, 1));
      setWord(said.slice(0, 1) === ' ' ? said.slice(1) : said.slice(2));
      // An empty row is hidden: left in the grid it would make the label a line taller than the layout counted.
      hideTrend(said.trim() === '');
      const top = Math.round(out.top * 2) / 2;
      if (top !== lastTop) {
        lastTop = top;
        root.style.transform = `translateY(${top}px)`;
      }
      hideLeader(!out.leader);
      if (out.leader) {
        const middle = out.height / 2;
        const dot = anchor - out.top;
        const style = `${Math.round(Math.min(middle, dot))}px ${Math.max(1, Math.round(Math.abs(dot - middle)))}px`;
        if (style !== lastLeader) {
          lastLeader = style;
          const [from, length] = style.split(' ');
          leader.style.top = from as string;
          leader.style.height = length as string;
        }
      }
    },
    clear: () => hide(true),
  };
}

/** Under this many px tall the rail's dots cannot be read apart: it hides instead (a phone's short screens). */
export const RAIL_MIN_PX = 100;
export const railFits = (heightPx: number): boolean => heightPx >= RAIL_MIN_PX;

export function createRadar(
  kits: readonly string[],
  trims: readonly string[] = [],
  tactics = false,
): Radar {
  // The most ticks any range puts on the lane (both sides); each is moved and relabeled as the range changes.
  const ticks = Array.from({ length: MAX_TICKS }, () => {
    const line = el('i', 'wr-tick-line');
    const label = el('b', 'wr-tick-label');
    const root = el('span', 'wr-tick', line, label);
    return { root, hide: hiddenSetter(root), setLabel: textSetter(label), top: topSetter(root) };
  });
  const pills = kits.map(createPill);
  const dots = kits.map((colour, kit) => createDot(colour, kit === 0, trims[kit]));
  const tacticLine = createTacticLine();

  const motoCap = el('i', 'wr-cap');
  const moto = el('span', 'wr-pin wr-moto', el('span', 'wr-moto-box', motoCap, motoIcon()));
  const lane = el(
    'div',
    'wr-rlane',
    ...ticks.map((t) => t.root),
    ...pills.map((p) => p.root),
    // You are drawn after the rivals, and the ref after everyone.
    ...dots.slice(1).map((d) => d.root),
    ...dots.slice(0, 1).map((d) => d.root),
    moto,
  );
  // At most you, every other group, and the ref.
  const labels = Array.from({ length: kits.length + 1 }, createLabel);
  const root = el(
    'div',
    'plate wr-radar',
    el('div', 'wr-radar-head', el('span', '', 'THE RACE'), el('span', 'wr-up', '▲ UP THE ROAD')),
    ...(tactics ? [tacticLine.root] : []),
    el('div', 'wr-rbody', lane, el('div', 'wr-labels', ...labels.map((l) => l.root))),
  );

  const pinMoto = pinSetter(moto);
  const setWatching = flagSetter(moto, 'wr-watching');
  const seen = new Uint8Array(dots.length);

  // Sizes change only when the lane is measured, which is a ResizeObserver callback, never
  // `update`. Along the lane they are kept in percent of its height; label sizes are px.
  let laneH = DEFAULT_LANE_PX;
  let sizes = { pitch: 0, motoBox: 0, line: 0, pad: 0 };
  /** A phone draws every label on one line, and no chip for the ref. */
  let compact = false;
  const setSizes = (heightPx: number, px: Record<keyof typeof DEFAULT_SIZES, number>): void => {
    laneH = heightPx;
    sizes = {
      pitch: (px.pitch / heightPx) * 100,
      motoBox: (px.box / heightPx) * 100,
      line: px.line,
      pad: px.pad,
    };
    compact = px.lines <= 1;
  };
  setSizes(DEFAULT_LANE_PX, DEFAULT_SIZES);

  let observer: ResizeObserver | undefined;
  let railObserver: ResizeObserver | undefined;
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
        box: num('--wr-moto-box', DEFAULT_SIZES.box),
        line: num('--wr-label-line', DEFAULT_SIZES.line),
        pad: num('--wr-label-pad', DEFAULT_SIZES.pad),
        lines: num('--wr-label-lines', DEFAULT_SIZES.lines),
      });
    });
    observer.observe(lane);
    // The whole rail's height decides whether it shows (visibility only: its size never changes).
    railObserver = new ResizeObserver(() => {
      root.classList.toggle('wr-cramped', !railFits(root.getBoundingClientRect().height));
    });
    railObserver.observe(root);
  }

  /** Every rider's gap to you over the last few race seconds: the trend words come from it. */
  const history = createGapHistory();
  /** How far the lane reaches: it steps to fit the farthest rider (see zoom.ts). */
  const zoom = createZoom();

  return {
    root,
    update(situation, riders, time, tactic, wordlessRef = false) {
      for (const r of riders) history.record(r.kit, time, r.gap);
      if (tactics) tacticLine.set(tactic);
      const known = new Map(riders.map((r) => [r.kit, r]));
      const range = zoom.update(
        time,
        situation.groups.flatMap((g) =>
          g.riders.filter((r) => !r.isPlayer).map((r) => riderGap(r.kit, g, known)),
        ),
      );
      const marks = ticksFor(zoom.target());
      const behindReach = (range * BEHIND_ROOM) / AHEAD_ROOM;
      ticks.forEach((tick, i) => {
        const mark = marks[i];
        // While the range eases, a tick the lane no longer reaches waits out of sight.
        const reaches = mark && (mark.t > 0 ? mark.t <= range : -mark.t <= behindReach);
        tick.hide(!reaches);
        // A tick out of use is blank as well as hidden: nothing (a screen reader, a test) reads its old label.
        tick.setLabel(mark && reaches ? mark.label : '');
        if (!mark || !reaches) return;
        tick.top(gapToY(mark.t, range));
      });
      const layout = layoutRadar(situation.groups, {
        range,
        pitch: sizes.pitch,
        motoBox: sizes.motoBox,
        motoGap: situation.moto.gap,
        riders,
      });

      seen.fill(0);
      for (const d of layout.dots) {
        const dot = dots[d.kit];
        if (!dot) continue;
        seen[d.kit] = 1;
        dot.hide(false);
        dot.pin(0, d.y);
        dot.rivet(d.rivet);
        dot.windUp(d.windUp);
        dot.lone(d.lone);
      }
      dots.forEach((dot, kit) => {
        if (!seen[kit]) dot.hide(true);
      });

      pills.forEach((pill, i) => {
        const g = layout.groups[i];
        const show = g?.pill === true;
        pill.hide(!show);
        if (!g || !show) return;
        pill.pin(0, g.y);
        pill.k(g.k);
        pill.span(g.span);
      });

      pinMoto(0, layout.motoY);
      setWatching(situation.moto.watching);

      // Labels: level with their dot's true height, then eased apart.
      const pitchPx = (sizes.pitch / 100) * laneH;
      const anchor = (e: LadderEntry): number => {
        if (e.kind === 'ref') return (layout.motoY / 100) * laneH;
        if (e.kind === 'you') return (YOU_Y / 100) * laneH;
        if (e.kind === 'lone') {
          const d = layout.dots.find((x) => x.kit === e.kit);
          if (d) return (d.y / 100) * laneH;
        }
        const g = layout.groups[e.groupIndex];
        return g ? (g.y / 100) * laneH + g.k * pitchPx : (YOU_Y / 100) * laneH;
      };
      const full = ladderEntries(situation.groups, riders, history.trend).filter(
        (entry) => !wordlessRef || entry.kind !== 'ref',
      );
      const entries = compact ? phoneEntries(full) : full;
      const inputs: LabelInput[] = entries.map((e) => ({
        key: e.key,
        kind: e.kind,
        y: anchor(e),
        lines: e.lines,
        hasGap: e.hasGap,
      }));
      const placed = layoutLabels(inputs, {
        line: sizes.line,
        pad: sizes.pad,
        laneH,
        leader: LEADER_PX,
      });
      labels.forEach((label, i) => {
        const entry = entries[i];
        const out = placed[i];
        if (!entry || !out) return label.clear();
        label.set(entry, out, (inputs[i] as LabelInput).y);
      });
    },
    reset() {
      setWatching(false);
      history.clear();
      zoom.reset();
      for (const dot of dots) dot.windUp(false);
    },
    dispose() {
      observer?.disconnect();
      railObserver?.disconnect();
    },
  };
}
