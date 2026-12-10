import { riderName } from '../riderName';
import type { Result } from '../../game/race';
import { PODIUM_COPY as WORDS } from '../copy';
import { el } from '../dom';
import { ordinal } from '../format';
import { prizeArtMarkup } from './prizeArt';
import {
  formatMoney,
  ledgerFor,
  podiumSlots,
  prizeFor,
  type PodiumSlot,
  type Prize,
} from './model';
import { createPressGate, type PressGate } from '../pressGate';
import './podium.css';

export interface PodiumOptions {
  /** Final classification, place order. */
  results: readonly Result[];
  onDone(): void;
  /** Told as each beat comes up (1 the podium, 2 the prize, 3 the receipt): the picture makes room for the card. */
  onBeat?: ((beat: number) => void) | undefined;
  reducedMotion?: boolean | undefined;
  /** Injected for tests; defaults to window.setTimeout / clearTimeout. */
  timers?: { set(fn: () => void, ms: number): number; clear(id: number): void };
  /** Injected for tests; defaults to createPressGate. Every beat gets a fresh gate as it appears. */
  makeGate?: (() => PressGate) | undefined;
}

export interface Podium {
  readonly root: HTMLElement;
  /** Jump straight to onDone. A no-op once the sequence has finished or been disposed. */
  skip(): void;
  /** Where each name goes on screen, 0 to 1 from the top left, for the riders on the podium by place. */
  moveLabels(points: readonly { place: number; x: number; y: number }[]): void;
  /** Stop everything and take the overlay out of the page. onDone is not called. */
  dispose(): void;
}

/**
 * Space and Enter are also the game's attack keys, and players mash them through the finish
 * line (on a phone the boost thumb sits where NEXT is). Keys, taps and the buttons only
 * arm this long after each beat appears; `skip()` itself always works.
 */
export const INPUT_GRACE = 600;

/**
 * The podium shows itself for this long (ms), then the prize appears. After that nothing
 * moves on by itself: the prize and the receipt are the joke, and each waits to be read.
 */
export const DURATIONS = { podium: 1600 } as const;

const NEXT_KEYS = new Set([' ', 'Enter']);
const SKIP_KEY = 'Escape';
const LAST_BEAT = 3;

/** A name under its box. The player's is marked and says so to a screen reader. */
function slot({ place, rider }: PodiumSlot): HTMLElement {
  const node = el('div', 'wp-slot');
  node.dataset['place'] = String(place);
  if (rider?.isPlayer) {
    node.classList.add('wp-you-slot');
    const marker = el('i', 'wp-marker');
    marker.setAttribute('role', 'img');
    marker.setAttribute('aria-label', 'You');
    node.append(marker);
  }
  node.append(el('p', 'wp-name', rider ? riderName(rider) : '—'));
  if (!rider) node.hidden = true;
  return node;
}

function prizeArt(prize: Prize): HTMLElement {
  const art = el('div', `wp-prize-art wp-art-${prize.kind}`);
  switch (prize.kind) {
    case 'check':
      art.append(
        el('span', 'wp-check-line', WORDS.check.payTo),
        el('b', 'wp-check-payee', WORDS.check.payee),
        el(
          'div',
          'wp-check-row',
          el('span', 'wp-check-words', WORDS.check.words),
          el('b', 'wp-check-sum', `${formatMoney(prize.cash)}.00`),
        ),
      );
      break;
    case 'socks':
    case 'sock':
    case 'walnuts':
      art.innerHTML = prizeArtMarkup(prize.kind);
      break;
    case 'nothing':
      break;
  }
  return art;
}

function prizePanel(prize: Prize, place: number): HTMLElement {
  if (prize.kind === 'nothing') return el('div', 'wp-prize wp-prize-none', prize.caption);
  return el(
    'div',
    'wp-prize',
    el(
      'p',
      'wp-prize-caption',
      el('span', 'wp-place', WORDS.placeLine(ordinal(place))),
      ' ',
      el('span', 'wp-wins', WORDS.winsLine),
    ),
    prizeArt(prize),
    el('p', 'wp-prize-name', prize.name),
  );
}

function ledgerPanel(place: number): HTMLElement {
  const ledger = ledgerFor(place);
  const lines = ledger.lines.map((line, i) => {
    const row = el('p', 'wp-line', el('span', '', line.label), el('span', '', line.value));
    row.style.setProperty('--i', String(i));
    return row;
  });
  const rule = el('i', 'wp-rule');
  rule.style.setProperty('--i', String(lines.length));
  const net = el('p', 'wp-net', el('span', '', WORDS.net), el('span', '', ledger.netText));
  net.style.setProperty('--i', String(lines.length + 1));
  const receipt = el('div', 'wp-receipt', ...lines, rule, net);
  receipt.style.setProperty('--step', '0.12s');
  return el('div', 'wp-ledger', receipt);
}

function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
    : false;
}

/**
 * The podium cutscene: three boxes, the player's prize, the receipt, then `onDone`.
 * The caller mounts `root` in the stage. It stays in place when the sequence ends (so it can
 * be faded or kept as a backdrop) and leaves only on `dispose()`.
 */
export function createPodium(options: PodiumOptions): Podium {
  const { results, onDone } = options;
  const timers = options.timers ?? {
    set: (fn, ms) => window.setTimeout(fn, ms),
    clear: (id) => window.clearTimeout(id),
  };
  // Every beat gets the results screen's protection: a sprinter still mashing or tapping a rhythm
  // must not be carried through the prize and the receipt (the joke does not land if it moves on).
  // A new gate is made as each beat appears, so each needs its own quiet spell and deliberate press.
  const makeGate = options.makeGate ?? createPressGate;
  let gate: PressGate | null = null;
  const reduced = options.reducedMotion ?? prefersReducedMotion();
  const root = el('div', 'wp-root');
  const player = results.find((r) => r.isPlayer);

  let finished = false;
  let disposed = false;
  let armed = false;
  let timer: number | null = null;
  let armTimer: number | null = null;
  /** Armed, and past any mashing or tapping that began before this beat appeared. */
  const ready = (): boolean => armed && (gate?.open() ?? false);

  const stop = (): void => {
    if (timer !== null) timers.clear(timer);
    if (armTimer !== null) timers.clear(armTimer);
    timer = armTimer = null;
    window.removeEventListener('keydown', onKey);
  };
  const finish = (): void => {
    if (finished || disposed) return;
    finished = true;
    stop();
    onDone();
  };
  function onKey(event: KeyboardEvent): void {
    if (event.repeat || finished) return;
    // Escape is its own deliberate key, never part of a rhythm: always immediate.
    if (event.key === SKIP_KEY) {
      event.preventDefault();
      return finish();
    }
    if (!ready() || !NEXT_KEYS.has(event.key)) return;
    event.preventDefault();
    advance();
  }

  const next = el('button', 'btn wp-next', WORDS.next);
  next.type = 'button';
  let beat = 1;
  /** Keys and taps only count once the beat has been on screen a moment. */
  const arm = (): void => {
    armed = false;
    gate = makeGate();
    if (armTimer !== null) timers.clear(armTimer);
    armTimer = timers.set(() => {
      armTimer = null;
      armed = true;
    }, INPUT_GRACE);
  };
  /** One beat on: podium → prize → receipt → done. */
  function advance(): void {
    if (finished || disposed) return;
    if (beat >= LAST_BEAT) return finish();
    if (timer !== null) timers.clear(timer);
    timer = null;
    beat += 1;
    root.dataset['beat'] = String(beat);
    options.onBeat?.(beat);
    if (beat === LAST_BEAT) next.textContent = WORDS.continueLabel;
    arm();
  }

  const slotNodes = (): HTMLElement[] => [...root.querySelectorAll<HTMLElement>('.wp-slot')];
  function moveLabels(points: readonly { place: number; x: number; y: number }[]): void {
    slotNodes().forEach((node) => {
      const point = points.find((p) => String(p.place) === node.dataset['place']);
      if (!point) return;
      node.style.setProperty('--wp-x', `${(point.x * 100).toFixed(2)}%`);
      node.style.setProperty('--wp-y', `${(point.y * 100).toFixed(2)}%`);
    });
  }

  // No player, or one who did not finish (DNF, DQ): no ceremony. The game still hears about it, just not synchronously.
  if (player?.status !== 'finished') {
    root.classList.add('wp-none');
    queueMicrotask(finish);
    return { root, skip: finish, moveLabels, dispose };
  }

  const prize = prizeFor(player.place);
  if (reduced) root.classList.add('wp-reduced');
  root.dataset['beat'] = '1';

  const skip = el('button', 'btn ghost wp-skip', WORDS.skip);
  skip.type = 'button';
  const slots = podiumSlots(results).map((s) => slot(s));
  const onPodium = player.place <= 3;
  root.append(
    el('div', 'wp-labels', ...slots),
    ...(onPodium ? [] : [el('p', 'wp-you', WORDS.youFinished(ordinal(player.place)))]),
    el(
      'div',
      'wp-panel',
      el('div', 'wp-card', prizePanel(prize, player.place), ledgerPanel(player.place)),
    ),
    el('div', 'wp-foot', skip, next),
  );
  options.onBeat?.(1);
  // Buttons, taps and keys all wait for the beat to have been on screen a moment.
  skip.addEventListener('click', (event) => {
    event.stopPropagation();
    if (ready()) finish();
  });
  next.addEventListener('click', (event) => {
    event.stopPropagation();
    if (ready()) advance();
  });
  root.addEventListener('click', () => ready() && advance());
  window.addEventListener('keydown', onKey);
  arm();
  // The podium gives way to the prize by itself; from there the player sets the pace.
  timer = timers.set(() => {
    timer = null;
    advance();
  }, DURATIONS.podium);

  function dispose(): void {
    disposed = true;
    stop();
    root.remove();
  }

  return { root, skip: finish, moveLabels, dispose };
}
