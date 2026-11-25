/** Hysteresis for labels: a new value must hold for a full second before it replaces the shown one. */

export const HOLD_MS = 1000;

export interface Held<K> {
  readonly shown: K | null;
  /** A challenger that differs from `shown`, and when it first appeared. */
  readonly pending: K | null;
  readonly since: number;
}

export function holdKey<K>(
  state: Held<K>,
  wanted: K,
  nowMs: number,
  holdMs: number = HOLD_MS,
): Held<K> {
  if (state.shown === null) return { shown: wanted, pending: null, since: nowMs };
  if (wanted === state.shown) return state.pending === null ? state : { ...state, pending: null };
  if (state.pending !== wanted) return { shown: state.shown, pending: wanted, since: nowMs };
  return nowMs - state.since >= holdMs ? { shown: wanted, pending: null, since: nowMs } : state;
}
