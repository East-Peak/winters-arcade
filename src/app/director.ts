/**
 * The callout director's rules, with no DOM and no clock of its own: state, an incoming
 * pop-up and the time go in; the new state and what to put up or take down come out. The
 * policy it applies is the table in `calloutPolicy.ts`.
 *
 * In three sentences. One BIG on screen at a time, the most important waiting one next, and
 * nothing already up is pushed off by a newer arrival (a message about the same thing is the
 * one exception: it takes the showing one's place, so boost reads "Double boost!" in place).
 * A paced BIG is held until `PACING_MS` after the last paced BIG, unless it outranks that one.
 * A message that has waited past its expiry is dropped, never shown stale.
 */
import { BANNER_MS, MAX_TOASTS, PACING_MS, POLICY } from './calloutPolicy';
import type { Popup } from './raceEffects';

export type Size = 'big' | 'toast';

/** On screen now. `id` is what the view is later told to take down. */
export interface Shown {
  readonly id: number;
  readonly popup: Popup;
  readonly size: Size;
  readonly until: number;
}

interface Waiting {
  readonly popup: Popup;
  readonly size: Size;
  readonly priority: number;
  readonly paced: boolean;
  readonly expiresAt: number;
  /** Arrival order, to break ties between equals. */
  readonly seq: number;
}

export interface DirectorState {
  readonly shown: readonly Shown[];
  readonly waiting: readonly Waiting[];
  /** When the last paced BIG went up, and how much it mattered. */
  readonly lastPaced: { readonly at: number; readonly priority: number } | null;
  /** Ids and arrival order come from one counter. */
  readonly next: number;
}

export interface Step {
  readonly state: DirectorState;
  readonly show: readonly Shown[];
  readonly hide: readonly number[];
}

export const idle: DirectorState = { shown: [], waiting: [], lastPaced: null, next: 0 };

/** Another rider's news, or a cue about nobody, is a toast; what happens to the player is BIG. */
const sizeOf = (popup: Popup): Size =>
  popup.rider !== undefined && popup.rider !== 0 ? 'toast' : POLICY[popup.key].size;

/** The same thing happening again, not a different thing: same key, same rider. */
const sameThing = (a: Popup, b: Popup): boolean => a.key === b.key && a.rider === b.rider;

function mayStart(
  w: Waiting,
  shown: readonly Shown[],
  lastPaced: DirectorState['lastPaced'],
  now: number,
): boolean {
  if (w.size === 'toast') return shown.filter((s) => s.size === 'toast').length < MAX_TOASTS;
  if (shown.some((s) => s.size === 'big')) return false;
  if (!w.paced || lastPaced === null) return true;
  return now - lastPaced.at >= PACING_MS || w.priority > lastPaced.priority;
}

/** Take down what has had its time, drop what has gone stale, put up what may go up. */
export function advance(state: DirectorState, now: number): Step {
  const hide = state.shown.filter((s) => s.until <= now).map((s) => s.id);
  let shown = state.shown.filter((s) => s.until > now);
  let lastPaced = state.lastPaced;
  let next = state.next;
  const show: Shown[] = [];
  const waiting: Waiting[] = [];
  const queue = state.waiting
    .filter((w) => w.expiresAt > now)
    .sort((a, b) => b.priority - a.priority || a.seq - b.seq);
  for (const w of queue) {
    if (!mayStart(w, shown, lastPaced, now)) {
      waiting.push(w);
      continue;
    }
    const up: Shown = { id: next++, popup: w.popup, size: w.size, until: now + BANNER_MS };
    shown = [...shown, up];
    show.push(up);
    if (w.paced && w.size === 'big') lastPaced = { at: now, priority: w.priority };
  }
  return { state: { shown, waiting, lastPaced, next }, show, hide };
}

/**
 * A pop-up arrives at `now`. It joins the queue and is not put up yet: everything that lands
 * in the same instant is weighed together by the next `advance`, so which of two simultaneous
 * messages goes first is a matter of priority, not of which was announced first. The one
 * exception is a message about what is already up, which takes its place at once.
 */
export function offer(state: DirectorState, popup: Popup, now: number): Step {
  const row = POLICY[popup.key];
  const size = sizeOf(popup);
  const showing = state.shown.find((s) => sameThing(s.popup, popup));
  if (showing) {
    const up: Shown = { id: state.next, popup, size, until: now + BANNER_MS };
    const shown = state.shown.map((s) => (s === showing ? up : s));
    return { state: { ...state, shown, next: state.next + 1 }, show: [up], hide: [showing.id] };
  }
  const waiting = [
    ...state.waiting.filter((w) => !sameThing(w.popup, popup)),
    {
      popup,
      size,
      priority: row.priority,
      paced: row.paced,
      expiresAt: now + row.expiryMs,
      seq: state.next,
    },
  ];
  return { state: { ...state, waiting, next: state.next + 1 }, show: [], hide: [] };
}

/** When something next changes without anything arriving; null when nothing is pending. */
export function nextDue(state: DirectorState): number | null {
  const times = [
    ...state.shown.map((s) => s.until),
    ...state.waiting.map((w) => w.expiresAt),
    ...(state.waiting.length > 0 && state.lastPaced ? [state.lastPaced.at + PACING_MS] : []),
  ];
  return times.length > 0 ? Math.min(...times) : null;
}
