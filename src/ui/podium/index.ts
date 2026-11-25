import type { Result } from '../../game/race';
import { el } from '../dom';
import { ledgerFor, podiumSlots, prizeFor, type PodiumSlot, type Prize } from './model';
import './podium.css';

export interface Kit {
  jersey: string;
  shorts: string;
  helmet: string;
}

export interface PodiumOptions {
  /** Final classification, place order. */
  results: readonly Result[];
  /** CSS colours by rider id. */
  kits: Readonly<Record<string, Kit>>;
  onDone(): void;
  reducedMotion?: boolean | undefined;
  /** Injected for tests; defaults to window.setTimeout / clearTimeout. */
  timers?: { set(fn: () => void, ms: number): number; clear(id: number): void };
}

export interface Podium {
  readonly root: HTMLElement;
  /** Jump straight to onDone. A no-op once the sequence has finished or been disposed. */
  skip(): void;
  /** Stop everything and take the overlay out of the page. onDone is not called. */
  dispose(): void;
}

/** How long each beat holds, in milliseconds. Together: 5.8 s. */
export const DURATIONS = { podium: 1600, prize: 1800, ledger: 2400 } as const;

const FALLBACK_KIT: Kit = { jersey: '#fff6dd', shorts: '#1d1b22', helmet: '#f7c81e' };
const SKIP_KEYS = new Set([' ', 'Enter', 'Escape']);

function part(name: string, background?: string): HTMLElement {
  const node = el('i', `wp-${name}`);
  if (background) node.style.background = background;
  return node;
}

/** A blocky rider: helmet, head, jersey, shorts, two legs. */
function figure(kit: Kit): HTMLElement {
  return el(
    'div',
    'wp-figure',
    part('helmet', kit.helmet),
    part('head'),
    part('jersey', kit.jersey),
    part('shorts', kit.shorts),
    el('div', 'wp-legs', part('leg'), part('leg')),
  );
}

function box(place: number): HTMLElement {
  const number = el('b', 'wp-number', String(place));
  if (place === 1) {
    return el('div', 'wp-box wp-box-stack', el('i', 'wp-crate'), el('i', 'wp-crate'), number);
  }
  if (place === 2) return el('div', 'wp-box', el('i', 'wp-crate'), number);
  return el('div', 'wp-box', el('i', 'wp-cooler'), number);
}

function slot({ place, rider }: PodiumSlot, kits: PodiumOptions['kits']): HTMLElement {
  const rise = el('div', 'wp-rise');
  if (rider) {
    if (rider.isPlayer) {
      const marker = el('i', 'wp-marker');
      marker.setAttribute('role', 'img');
      marker.setAttribute('aria-label', 'You');
      rise.append(marker);
    }
    rise.append(figure(kits[rider.id] ?? FALLBACK_KIT));
  }
  rise.append(box(place));
  const node = el('div', 'wp-slot', rise, el('p', 'wp-name', rider ? rider.name : '—'));
  node.dataset['place'] = String(place);
  return node;
}

function prizeArt(prize: Prize): HTMLElement {
  const art = el('div', `wp-prize-art wp-art-${prize.kind}`);
  switch (prize.kind) {
    case 'cheque':
      art.append(
        el('span', 'wp-cheque-line', 'PAY TO THE ORDER OF:'),
        el('b', 'wp-cheque-payee', 'YOU'),
        el(
          'div',
          'wp-cheque-row',
          el('span', 'wp-cheque-words', 'TWENTY DOLLARS AND 00/100'),
          el('b', 'wp-cheque-sum', '$20.00'),
        ),
      );
      break;
    case 'socks':
      art.append(el('i', 'wp-sock'), el('i', 'wp-sock wp-sock-b'), el('i', 'wp-fist'));
      art.append(el('i', 'wp-fist wp-fist-b'));
      break;
    case 'sock':
      art.append(el('i', 'wp-sock'), el('i', 'wp-fist'));
      break;
    case 'walnuts':
      art.append(
        el('i', 'wp-bag', el('b', '', 'WALNUTS')),
        el('i', 'wp-nut'),
        el('i', 'wp-nut wp-nut-b'),
      );
      break;
    case 'nothing':
      break;
  }
  return art;
}

function prizePanel(prize: Prize): HTMLElement {
  if (prize.kind === 'nothing') return el('div', 'wp-prize wp-prize-none', prize.caption);
  return el(
    'div',
    'wp-prize',
    el('p', 'wp-prize-caption', prize.caption),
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
  const net = el('p', 'wp-net', el('span', '', 'NET'), el('span', '', ledger.netText));
  net.style.setProperty('--i', String(lines.length + 1));
  return el('div', 'wp-ledger', el('div', 'wp-receipt', ...lines, el('i', 'wp-rule'), net));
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
  const { results, kits, onDone } = options;
  const timers = options.timers ?? {
    set: (fn, ms) => window.setTimeout(fn, ms),
    clear: (id) => window.clearTimeout(id),
  };
  const reduced = options.reducedMotion ?? prefersReducedMotion();
  const root = el('div', 'wp-root');
  const player = results.find((r) => r.isPlayer);

  let finished = false;
  let disposed = false;
  let timer: number | null = null;

  const stop = (): void => {
    if (timer !== null) timers.clear(timer);
    timer = null;
    window.removeEventListener('keydown', onKey);
  };
  const finish = (): void => {
    if (finished || disposed) return;
    finished = true;
    stop();
    onDone();
  };
  function onKey(event: KeyboardEvent): void {
    if (event.repeat || !SKIP_KEYS.has(event.key)) return;
    event.preventDefault();
    finish();
  }

  // No player, or a disqualified one: no ceremony. The game still hears about it, just not synchronously.
  if (!player || player.status === 'dq') {
    root.classList.add('wp-none');
    queueMicrotask(finish);
    return { root, skip: finish, dispose };
  }

  const prize = prizeFor(player.place);
  if (reduced) root.classList.add('wp-reduced');
  root.dataset['beat'] = '1';

  const skip = el('button', 'btn ghost wp-skip', 'SKIP');
  skip.type = 'button';
  root.append(
    el('div', 'wp-stage', el('div', 'wp-slots', ...podiumSlots(results).map((s) => slot(s, kits)))),
    el('div', 'wp-panel', prizePanel(prize), ledgerPanel(player.place)),
    el('div', 'wp-foot', skip),
  );
  // A tap anywhere, the button included, ends it.
  root.addEventListener('click', finish);
  window.addEventListener('keydown', onKey);

  const steps: [beat: string | null, wait: number][] = [
    ['2', DURATIONS.podium],
    ['3', DURATIONS.prize],
    [null, DURATIONS.ledger],
  ];
  const next = (i: number): void => {
    const step = steps[i];
    if (!step) return;
    timer = timers.set(() => {
      timer = null;
      if (step[0] === null) return finish();
      root.dataset['beat'] = step[0];
      next(i + 1);
    }, step[1]);
  };
  next(0);

  function dispose(): void {
    disposed = true;
    stop();
    root.remove();
  }

  return { root, skip: finish, dispose };
}
