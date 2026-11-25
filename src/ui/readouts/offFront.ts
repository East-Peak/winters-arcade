/** Hysteresis for the off-the-front tag: once up, it stays until the gap has been gone for a beat. */

export const HOLD_MS = 1000;

export interface OffFrontInfo {
  readonly id: string;
  readonly name: string;
  readonly kit: number;
  readonly seconds: number;
}

export interface HeldOffFront {
  readonly shown: OffFrontInfo | null;
  /** Timestamp of the first frame the readout stopped reporting it; null while it is reported. */
  readonly absentSince: number | null;
}

export function holdOffFront(
  state: HeldOffFront,
  current: OffFrontInfo | null,
  nowMs: number,
): HeldOffFront {
  if (current) return { shown: current, absentSince: null };
  if (!state.shown) return state;
  const since = state.absentSince ?? nowMs;
  return nowMs - since >= HOLD_MS
    ? { shown: null, absentSince: null }
    : { shown: state.shown, absentSince: since };
}
