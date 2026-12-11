import { expect, it, vi } from 'vitest';
import type { GameView } from './game';
import { deferredView, afterPaint } from './deferredView';

it('does not fetch UI until mounted, then replays transitions in order and forwards future calls', async () => {
  const calls: string[] = [];
  const view = Object.fromEntries(
    ['title', 'race', 'pauseMenu', 'racing', 'finished', 'podium', 'results'].map((key) => [
      key,
      () => calls.push(key),
    ]),
  ) as unknown as GameView;
  const load = vi.fn(async () => view);
  const deferred = deferredView(load);
  deferred.view.race();
  deferred.view.finished(false);
  expect(load).not.toHaveBeenCalled();
  expect(calls).toEqual([]);
  const mounted = deferred.mount();
  deferred.view.racing();
  await mounted;
  await deferred.mount();
  deferred.view.finished(true);
  expect(load).toHaveBeenCalledTimes(1);
  expect(calls).toEqual(['race', 'finished', 'racing', 'finished']);
  expect(deferred.ready()).toBe(true);
});
it('keeps the screen unavailable if its import fails', async () => {
  const deferred = deferredView(async () => {
    throw new Error('offline');
  });
  await expect(deferred.mount()).rejects.toThrow('offline');
  expect(deferred.ready()).toBe(false);
});
it('waits across a paint opportunity before starting deferred work', async () => {
  const frames: (() => void)[] = [];
  const tasks: (() => void)[] = [];
  const work = vi.fn();
  const done = afterPaint(
    (cb) => frames.push(cb),
    (cb) => tasks.push(cb),
  ).then(work);
  expect(work).not.toHaveBeenCalled();
  frames.shift()!();
  await Promise.resolve();
  expect(work).not.toHaveBeenCalled();
  tasks.shift()!();
  await done;
  expect(work).toHaveBeenCalledTimes(1);
});
