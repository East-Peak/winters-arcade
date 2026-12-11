import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});
it('requests Tone while the backend module is still downloading', async () => {
  let release!: () => void;
  const download = new Promise<void>((resolve) => {
    release = resolve;
  });
  let toneRequested = false;
  vi.doMock('./toneBackend', async () => {
    await download;
    return { createToneBackend: async () => ({}) };
  });
  vi.doMock('tone', () => {
    toneRequested = true;
    return {};
  });
  vi.stubGlobal('navigator', {});
  vi.stubGlobal('window', {
    AudioContext: class {
      destination = {};
      resume = async () => undefined;
      close = async () => undefined;
      createBuffer = () => ({});
      createBufferSource = () => ({ connect() {}, start() {}, buffer: null });
    },
  });
  const { loadToneBackend } = await import('./contextLoader');
  const pending = loadToneBackend();
  try {
    await vi.waitFor(() => expect(toneRequested).toBe(true), { timeout: 100 });
  } finally {
    release();
    await pending;
  }
});
