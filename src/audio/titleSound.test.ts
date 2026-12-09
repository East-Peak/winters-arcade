import { expect, it, vi } from 'vitest';
import { createTitleSound } from './titleSound';
import { oneShot } from './oneshots';

it('is silent until called by an interaction, starts in that call and shares the audio port', async () => {
  const audio = { start: vi.fn(async () => true), event: vi.fn(), muted: false, silenced: false };
  const sound = createTitleSound(audio);
  expect(audio.start).not.toHaveBeenCalled();
  sound('uiConfirm');
  expect(audio.start).toHaveBeenCalledOnce();
  await Promise.resolve();
  expect(audio.event).toHaveBeenCalledWith('uiConfirm');
  audio.muted = true;
  sound('uiTap');
  await Promise.resolve();
  expect(audio.event).toHaveBeenCalledTimes(1);
});
it('drops stale, muted and hidden pending sounds and tolerates unavailable audio', async () => {
  let ready!: (ok: boolean) => void;
  const audio = {
    start: () =>
      new Promise<boolean>((resolve) => {
        ready = resolve;
      }),
    event: vi.fn(),
    muted: false,
    silenced: false,
  };
  const sound = createTitleSound(audio);
  sound('uiTap');
  const first = ready;
  sound('uiConfirm');
  first(true);
  await Promise.resolve();
  expect(audio.event).not.toHaveBeenCalled();
  audio.muted = true;
  ready(true);
  await Promise.resolve();
  expect(audio.event).not.toHaveBeenCalled();
  expect(() =>
    createTitleSound({
      ...audio,
      muted: false,
      start: () => {
        throw Error('unavailable');
      },
    })('uiTap'),
  ).not.toThrow();
  createTitleSound({
    ...audio,
    muted: false,
    start: async () => {
      throw Error('unavailable');
    },
  })('uiTap');
  await Promise.resolve();
});
it('synthesizes a short tick, fuller confirm and low dull rejection', () => {
  const tick = oneShot('uiTap', 0);
  const confirm = oneShot('uiConfirm', 0);
  const nope = oneShot('uiNope', 0);
  expect(tick.duration).toBeLessThan(0.05);
  expect(confirm.duration).toBeGreaterThan(tick.duration);
  expect(confirm.duration).toBeLessThan(0.25);
  expect(nope.notes[0]?.voice).toBe('thump');
  expect(nope.notes[0]!.freq).toBeLessThan(200);
});
it('keeps the last riffle tick and its landing confirm once audio is ready', async () => {
  const audio = { start: vi.fn(async () => true), event: vi.fn(), muted: false, silenced: false };
  const sound = createTitleSound(audio);
  sound('uiTap');
  await Promise.resolve();
  audio.event.mockClear();
  sound('uiTap');
  sound('uiConfirm');
  await Promise.resolve();
  expect(audio.event.mock.calls).toEqual([['uiTap'], ['uiConfirm']]);
});
