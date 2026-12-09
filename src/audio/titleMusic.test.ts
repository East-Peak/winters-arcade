import { afterEach, expect, it, vi } from 'vitest';
import { SILENT } from '../audioPort';
import { createOffChoice } from '../ui/offChoice';
import { createTitleMusic, titleTune, TITLE_MUSIC_DB } from './titleMusic';

afterEach(() => vi.useRealTimers());
function setup() {
  vi.useFakeTimers();
  const audio = {
    ...SILENT,
    muted: false,
    musicOff: false,
    start: vi.fn(async () => true),
    startMusic: vi.fn(),
    stopMusic: vi.fn(),
    setTune: vi.fn(),
    setMusicLevel: vi.fn(),
    setTerrain: vi.fn(),
    setHurry: vi.fn(),
    setPaused: vi.fn(),
  };
  const choice = createOffChoice({ read: () => null, write: vi.fn() }, vi.fn());
  const music = createTitleMusic(audio, choice);
  return { audio, choice, music };
}
it('chooses the default for the menu or unbuilt races, and the course tune in the picker', () => {
  expect(titleTune('menu', 'b', false)).toBe('a');
  expect(titleTune('picker', 'b', false)).toBe('b');
  expect(titleTune('picker', undefined, false)).toBe('a');
  expect(titleTune('picker', 'b', true)).toBeNull();
  expect(TITLE_MUSIC_DB).toBe(-8);
});
it('never starts before a gesture, starts synchronously on it, and does not restart an unchanged tune', async () => {
  const { music, audio } = setup();
  music.select('menu');
  await vi.advanceTimersByTimeAsync(1000);
  expect(audio.start).not.toHaveBeenCalled();
  music.gesture();
  expect(audio.start).toHaveBeenCalledOnce();
  await vi.advanceTimersByTimeAsync(0);
  expect(audio.startMusic).toHaveBeenCalledOnce();
  music.select('picker', 'a');
  music.gesture();
  await vi.advanceTimersByTimeAsync(1000);
  expect(audio.startMusic).toHaveBeenCalledOnce();
});
it('settles for 350 ms, fades out and in, and cancels superseded choices', async () => {
  const { music, audio } = setup();
  music.select('menu');
  music.gesture();
  await vi.advanceTimersByTimeAsync(0);
  music.select('picker', 'b');
  await vi.advanceTimersByTimeAsync(349);
  expect(audio.setTune).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(1);
  expect(audio.setMusicLevel).toHaveBeenLastCalledWith(-Infinity, 0.15);
  await vi.advanceTimersByTimeAsync(150);
  expect(audio.setTune).toHaveBeenLastCalledWith('b');
  expect(audio.setMusicLevel).toHaveBeenLastCalledWith(-8, 0.15);
  music.select('picker', 'c');
  music.select('picker', 'b');
  await vi.advanceTimersByTimeAsync(1000);
  expect(audio.startMusic).toHaveBeenCalledTimes(2);
});
it('shares the switch, silences on leave, and cannot start stale title music over a race', async () => {
  const { music, audio, choice } = setup();
  music.select('menu');
  music.gesture();
  await vi.advanceTimersByTimeAsync(0);
  choice.toggle();
  expect(audio.stopMusic).toHaveBeenCalled();
  choice.toggle();
  await vi.advanceTimersByTimeAsync(0);
  expect(audio.startMusic).toHaveBeenCalledTimes(2);
  music.select('picker', 'b');
  music.leave();
  await vi.advanceTimersByTimeAsync(1000);
  expect(audio.startMusic).toHaveBeenCalledTimes(2);
  expect(audio.setMusicLevel).toHaveBeenLastCalledWith(0, 0);
  music.select('menu');
  await vi.advanceTimersByTimeAsync(0);
  expect(audio.startMusic).toHaveBeenCalledTimes(3);
});
it('ignores a delayed load after leaving and can retry a failed gesture', async () => {
  const { music, audio } = setup();
  audio.start.mockResolvedValueOnce(false);
  music.select('menu');
  music.gesture();
  await vi.advanceTimersByTimeAsync(0);
  expect(audio.startMusic).not.toHaveBeenCalled();
  let resolve!: (ready: boolean) => void;
  audio.start.mockImplementationOnce(
    () =>
      new Promise((r) => {
        resolve = r;
      }),
  );
  music.gesture();
  music.leave();
  resolve(true);
  await vi.advanceTimersByTimeAsync(0);
  expect(audio.startMusic).not.toHaveBeenCalled();
});
