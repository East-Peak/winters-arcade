/**
 * Timers that stand still while the game is paused. A pop-up's lifetime or a card's hold is
 * game time, not wall time: pausing for a minute must not use it up.
 */

export interface Timers {
  /** Like `setTimeout`; returns a cancel. While paused, the delay only counts once resumed. */
  after(fn: () => void, ms: number): () => void;
  pause(): void;
  resume(): void;
  /** Cancel everything pending. */
  clear(): void;
}

interface Pending {
  fn: () => void;
  /** Milliseconds still to run. */
  left: number;
  startedAt: number;
  handle: ReturnType<typeof setTimeout> | null;
}

export function createTimers(): Timers {
  const pending = new Set<Pending>();
  let paused = false;

  const launch = (timer: Pending): void => {
    timer.startedAt = performance.now();
    timer.handle = setTimeout(() => {
      pending.delete(timer);
      timer.fn();
    }, timer.left);
  };

  return {
    after(fn, ms) {
      const timer: Pending = { fn, left: ms, startedAt: 0, handle: null };
      pending.add(timer);
      if (!paused) launch(timer);
      return () => {
        if (timer.handle !== null) clearTimeout(timer.handle);
        pending.delete(timer);
      };
    },
    pause() {
      if (paused) return;
      paused = true;
      const now = performance.now();
      for (const timer of pending) {
        if (timer.handle !== null) clearTimeout(timer.handle);
        timer.handle = null;
        timer.left = Math.max(0, timer.left - (now - timer.startedAt));
      }
    },
    resume() {
      if (!paused) return;
      paused = false;
      for (const timer of pending) launch(timer);
    },
    clear() {
      for (const timer of pending) if (timer.handle !== null) clearTimeout(timer.handle);
      pending.clear();
    },
  };
}

export interface PauseClock {
  /** Milliseconds of play so far: the wall clock with every pause taken out. */
  now(): number;
  pause(): void;
  resume(): void;
}

/** For things that read the clock themselves (the radar's hold times): they resume where they stopped. */
export function createPauseClock(wall: () => number): PauseClock {
  let lost = 0;
  let pausedAt: number | null = null;
  return {
    now: () => (pausedAt ?? wall()) - lost,
    pause() {
      pausedAt ??= wall();
    },
    resume() {
      if (pausedAt === null) return;
      lost += wall() - pausedAt;
      pausedAt = null;
    },
  };
}
