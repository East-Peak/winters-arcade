import type { GameView } from './game';

/** Keep screen code off the canvas startup path without losing early screen transitions. */
export function deferredView(load: () => Promise<GameView>) {
  let target: GameView | null = null;
  let mounting: Promise<void> | undefined;
  const pending: ((view: GameView) => void)[] = [];
  const send = (call: (view: GameView) => void): void => {
    if (target) call(target);
    else pending.push(call);
  };
  const view: GameView = {
    title: (...args) => send((v) => v.title(...args)),
    race: (...args) => send((v) => v.race(...args)),
    pauseMenu: (...args) => send((v) => v.pauseMenu(...args)),
    racing: (...args) => send((v) => v.racing(...args)),
    finished: (...args) => send((v) => v.finished(...args)),
    podium: (...args) => send((v) => v.podium(...args)),
    results: (...args) => send((v) => v.results(...args)),
  };
  return {
    view,
    ready: () => target !== null,
    mount: (): Promise<void> =>
      (mounting ??= load().then((made) => {
        target = made;
        for (const call of pending.splice(0)) call(made);
      })),
  };
}

/** Call after drawing: the next animation callback plus a task leaves a paint opportunity. */
export function afterPaint(
  frame: (callback: () => void) => unknown = requestAnimationFrame,
  task: (callback: () => void) => unknown = (callback) => setTimeout(callback, 0),
): Promise<void> {
  return new Promise((resolve) => frame(() => task(resolve)));
}
