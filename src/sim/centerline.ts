import { TUNING, type CenterlineTuning } from './tuning';

export interface CenterlineState {
  readonly timeOver: number;
  readonly reported: 'none' | 'closeCall' | 'offense';
}

export const newCenterline = (): CenterlineState => ({ timeOver: 0, reported: 'none' });

/**
 * Yellow-line detector. "Over" means d < overLineD (-0.3 m). Only time spent over
 * the line accumulates. The first step where timeOver exceeds offenseTime (0.5 s)
 * decides the event from the moto's distance AT THAT MOMENT (|distance| <= 60 m is
 * an offense, else a closeCall); being in range for the whole 0.5 s is not
 * required. A closeCall may upgrade to a single offense later in the same
 * excursion if the moto comes within range. Returning to d >= overLineD resets.
 */
export function stepCenterline(
  state: CenterlineState,
  input: { readonly d: number; readonly motoDistance: number; readonly dt: number },
  t: CenterlineTuning = TUNING.centerline,
): { state: CenterlineState; event: 'offense' | 'closeCall' | null } {
  if (!(input.d < t.overLineD)) return { state: newCenterline(), event: null };

  const timeOver = state.timeOver + input.dt;
  if (timeOver <= t.offenseTime) {
    return { state: { timeOver, reported: state.reported }, event: null };
  }
  const inRange = Math.abs(input.motoDistance) <= t.motoRange;
  if (inRange && state.reported !== 'offense') {
    return { state: { timeOver, reported: 'offense' }, event: 'offense' };
  }
  if (!inRange && state.reported === 'none') {
    return { state: { timeOver, reported: 'closeCall' }, event: 'closeCall' };
  }
  return { state: { timeOver, reported: state.reported }, event: null };
}
