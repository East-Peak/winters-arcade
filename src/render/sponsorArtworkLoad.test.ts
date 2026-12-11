// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.resetModules();
});

it('waits for a paint opportunity before starting the shared artwork request', async () => {
  vi.useFakeTimers();
  const frames: FrameRequestCallback[] = [];
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => frames.push(cb));
  const images: { onload: () => void; onerror: () => void; src: string }[] = [];
  vi.stubGlobal(
    'Image',
    class {
      onload = () => {};
      onerror = () => {};
      src = '';
      constructor() {
        images.push(this);
      }
    },
  );
  const { loadArtwork } = await import('./sponsorAtlas');
  const first = loadArtwork();
  expect(loadArtwork()).toBe(first);
  expect(images).toHaveLength(0);
  frames.shift()!(0);
  expect(images).toHaveLength(0);
  frames.shift()!(16);
  expect(images).toHaveLength(0);
  await vi.runAllTimersAsync();
  expect(images).toHaveLength(1);
  expect(images[0]!.src).toContain('course-atlas.webp');
  images[0]!.onload();
  expect((await first)?.image).toBe(images[0]);
  expect(loadArtwork()).toBe(first);
});

it('keeps lettered boards when artwork fails', async () => {
  vi.useFakeTimers();
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    cb(0);
    return 1;
  });
  vi.stubGlobal(
    'Image',
    class {
      onerror = () => {};
      set src(_url: string) {
        this.onerror();
      }
    },
  );
  const { loadArtwork } = await import('./sponsorAtlas');
  const pending = loadArtwork();
  await vi.runAllTimersAsync();
  expect(await pending).toBeNull();
});
