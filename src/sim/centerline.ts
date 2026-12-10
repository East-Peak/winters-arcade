import { TUNING, type CenterlineTuning } from './tuning';

/** Moto offset relative to rider: sight is 15 m back and 60 m forward. */
export const refSees = (offset: number): boolean => offset >= -60 && offset <= 15;

export interface CenterlineState {
  readonly timeOver: number;
  readonly reported: 'none' | 'closeCall' | 'offense';
}

export const newCenterline = (): CenterlineState => ({ timeOver: 0, reported: 'none' });

/** Below this, timers snap to 0 (float residue from fixed-timestep accumulation). */
const EPS = 1e-9;

/**
 * Yellow-line detector. Callers must use a fixed timestep; a non-finite or
 * non-positive dt is ignored.
 *
 * "Over" means d < overLineD (-0.3 m). Time over the line accumulates; time back
 * in lane decays the clock at 1 s/s (floored at 0) and the report only clears when
 * it reaches 0, so dithering over the line is still punished. The first step where
 * timeOver exceeds offenseTime (0.5 s) decides the event from the moto's distance
 * AT THAT MOMENT (|distance| <= motoRange (40 m) is an offense, else a closeCall); being in
 * range for the whole 0.5 s is not required, so a moto arriving mid-excursion
 * busts at once. A closeCall may upgrade to an offense later in the same
 * excursion. After an offense the detector re-arms (clock 0, report 'none'), so
 * staying over the line is busted again 0.5 s later.
 */
export function stepCenterline(
  state: CenterlineState,
  input: {
    readonly d: number;
    readonly motoDistance: number;
    readonly dt: number;
    readonly refRule?: 'classic' | 'gamble';
  },
  t: CenterlineTuning = TUNING.centerline,
): { state: CenterlineState; event: 'offense' | 'closeCall' | null } {
  if (!Number.isFinite(input.dt) || input.dt <= 0) return { state, event: null };

  if (!(input.d < t.overLineD)) {
    const left = state.timeOver - input.dt;
    if (left <= EPS) return { state: newCenterline(), event: null };
    return { state: { timeOver: left, reported: state.reported }, event: null };
  }

  const timeOver = state.timeOver + input.dt;
  if (timeOver <= t.offenseTime) {
    return { state: { timeOver, reported: state.reported }, event: null };
  }
  const inRange =
    input.refRule === 'gamble'
      ? refSees(input.motoDistance)
      : Math.abs(input.motoDistance) <= t.motoRange;
  if (inRange) {
    return state.reported === 'offense'
      ? { state: { timeOver, reported: 'offense' }, event: null }
      : { state: newCenterline(), event: 'offense' };
  }
  if (input.refRule === 'gamble') return { state: { timeOver, reported: 'none' }, event: null };
  if (state.reported === 'none') {
    return { state: { timeOver, reported: 'closeCall' }, event: 'closeCall' };
  }
  return { state: { timeOver, reported: state.reported }, event: null };
}
