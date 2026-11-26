export interface InputState {
  /** −1 (left) … +1 (right), smoothed. */
  steer: number;
  /** True exactly once per press, on the first poll after the press. */
  actionPressed: boolean;
  /** Held: ease off the pedals — coast, brake, drift back and get your breath. */
  ease: boolean;
  /** Held: push on — more speed, paid for in Legs. */
  push: boolean;
}

export interface InputSource {
  poll(dt: number): InputState;
  /**
   * A new race begins: the start gesture is consumed. Drops any press still waiting to be
   * polled, and ignores keys held right now until they are let go.
   */
  flush(): void;
  dispose(): void;
}

export interface SteerRates {
  /** Units per second when steering toward a direction. */
  attack: number;
  /** Units per second when returning to centre. */
  release: number;
}

export const DEFAULT_STEER_RATES: SteerRates = { attack: 6, release: 9 };

export function steerTarget(leftDown: boolean, rightDown: boolean): -1 | 0 | 1 {
  if (leftDown === rightDown) return 0;
  return leftDown ? -1 : 1;
}

/** Linear slew toward `target`; linear motion keeps it independent of step size. */
export function approachSteer(
  current: number,
  target: number,
  dt: number,
  rates: SteerRates = DEFAULT_STEER_RATES,
): number {
  if (!(dt > 0)) return current;
  const rate = target === 0 ? rates.release : rates.attack;
  const step = rate * dt;
  const delta = target - current;
  return Math.abs(delta) <= step ? target : current + Math.sign(delta) * step;
}

export interface EdgeLatch {
  /** Feed the raw button state; a false→true transition arms the latch. */
  set(down: boolean): void;
  /** True once per armed press, then clears. */
  consume(): boolean;
  reset(): void;
}

export function createEdgeLatch(): EdgeLatch {
  let down = false;
  let pending = false;
  return {
    set(next) {
      if (next && !down) pending = true;
      down = next;
    },
    consume() {
      const was = pending;
      pending = false;
      return was;
    },
    reset() {
      down = false;
      pending = false;
    },
  };
}
