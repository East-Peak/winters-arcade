import { afterEach, expect, it, vi } from 'vitest';
const createToneBackend = vi.hoisted(() => vi.fn());
vi.mock('tone', () => ({}));
vi.mock('./toneBackend', () => ({ createToneBackend }));
import { loadToneBackend, nudgeContext } from './contextLoader';
import { TUNES } from './tune';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});
function installContext() {
  const resume = vi.fn(async () => undefined);
  const close = vi.fn(async () => undefined);
  const start = vi.fn();
  const ctx = {
    resume,
    close,
    createBufferSource: () => ({ connect: vi.fn(), start, buffer: null }),
    createBuffer: vi.fn(),
    destination: {},
  };
  vi.stubGlobal('window', {
    AudioContext: class {
      constructor() {
        return ctx;
      }
    },
  });
  vi.stubGlobal('navigator', {});
  return { ctx, resume, close, start };
}
it('unlocks synchronously before importing backend code and lets another tap resume the pending context', async () => {
  const { ctx, resume, start } = installContext();
  const backend = {};
  createToneBackend.mockResolvedValue(backend);
  const loaded = loadToneBackend(TUNES.b);
  expect(resume).toHaveBeenCalledTimes(1);
  expect(start).toHaveBeenCalledWith(0);
  expect(createToneBackend).not.toHaveBeenCalled();
  nudgeContext();
  expect(resume).toHaveBeenCalledTimes(2);
  expect(await loaded).toBe(backend);
  expect(createToneBackend).toHaveBeenCalledWith(
    expect.any(Object),
    ctx,
    TUNES.b,
    expect.any(Function),
  );
  nudgeContext();
  expect(resume).toHaveBeenCalledTimes(2);
});
it('closes the unlocked context when backend loading fails', async () => {
  const { close } = installContext();
  createToneBackend.mockRejectedValue(new Error('offline'));
  await expect(loadToneBackend()).rejects.toThrow('offline');
  expect(close).toHaveBeenCalledTimes(1);
});
