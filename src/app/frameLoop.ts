/**
 * The game's frame loop, without a browser in it. Time comes in as the argument of `frame`
 * and input through `poll`, so tests drive it with a made-up clock; the wiring hands it
 * `requestAnimationFrame`'s timestamps and the real keyboard and touch sources.
 */

/** A backgrounded tab returns with a huge gap: never simulate more than this much of it. */
export const MAX_BANK_SECONDS = 0.25;

export interface FrameLoopDeps<Polled> {
  /** The fixed simulation step, seconds. */
  dt: number;
  /** Read the input for one step. Called once per step, never on a frame that takes none. */
  poll(dt: number): Polled;
  step(polled: Polled): void;
  /** No picture, no race: while the browser has taken the GPU away, nothing steps. */
  contextLost(): boolean;
  /** The clock's reading when the loop starts (ms). Defaults to the first frame's own time. */
  startAt?: number;
}

export interface FrameLoop {
  /** One display frame at `nowMs`. Returns how far it sits between two steps, 0 up to (not including) 1. */
  frame(nowMs: number): number;
  /** Hold the race: frames go by, nothing steps and no input is read. */
  pause(): void;
  /** Carry on from now: no time is owed for the pause, and the step bank starts empty. */
  resume(): void;
  readonly paused: boolean;
  /** Fixed steps taken so far (for tests and the probe). */
  readonly stepsTaken: number;
}

export function createFrameLoop<Polled>(deps: FrameLoopDeps<Polled>): FrameLoop {
  const { dt } = deps;
  let last = deps.startAt ?? null;
  let bank = 0;
  let paused = false;
  let steps = 0;

  return {
    frame(nowMs) {
      const gap = last === null ? 0 : (nowMs - last) / 1000;
      last = nowMs;
      if (paused || deps.contextLost()) {
        bank = 0;
        return 0;
      }
      bank = Math.min(MAX_BANK_SECONDS, bank + gap);
      // Input is read once per step. The edge latches behind `poll` hand a press to the first
      // step that asks, so a frame that catches up with several steps fires an action once,
      // and a frame with none leaves the press waiting for the next.
      while (bank >= dt) {
        deps.step(deps.poll(dt));
        steps += 1;
        bank -= dt;
      }
      return bank / dt;
    },
    pause() {
      paused = true;
      bank = 0;
    },
    resume() {
      paused = false;
      bank = 0;
      // The next frame measures from itself, not from before the pause.
      last = null;
    },
    get paused() {
      return paused;
    },
    get stepsTaken() {
      return steps;
    },
  };
}
