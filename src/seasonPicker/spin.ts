export interface SpinState {
  readonly angle: number;
  readonly velocity: number;
  readonly direction: -1 | 1;
  readonly elapsed: number;
  readonly enter: number;
}
export function initialSpin(): SpinState {
  return { angle: 0, velocity: 0.5, direction: 1, elapsed: 0.45, enter: 1 };
}
/** Call when the selected course changes; preserve the current rotation angle. */
export function kick(state: SpinState, direction: -1 | 1): SpinState {
  return { ...state, direction, velocity: 15 * direction, elapsed: 0, enter: 0 };
}
/** Rotation caps frame time at 50 ms; entrance uses actual elapsed wall time. */
export function spin(state: SpinState, dtSeconds: number): SpinState {
  if (!Number.isFinite(dtSeconds) || dtSeconds < 0) throw new RangeError('Invalid elapsed time');
  const dt = Math.min(0.05, dtSeconds);
  const velocity = state.velocity + (0.45 - state.velocity) * Math.min(1, dt * 4.5);
  const elapsed = Math.min(0.45, state.elapsed + dtSeconds);
  return {
    ...state,
    velocity,
    angle: state.angle + velocity * dt,
    elapsed,
    enter: 1 - (1 - elapsed / 0.45) ** 3,
  };
}
