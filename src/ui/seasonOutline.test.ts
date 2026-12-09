// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { mountOutline } from './seasonOutline';
import { paint } from '../seasonPicker/paint';
vi.mock('../seasonPicker/paint', () => ({ paint: vi.fn() }));
afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
it('draws once without spinning for reduced motion, resizes, and releases resources', () => {
  const listeners: Record<string, () => void> = {};
  const media = {
    matches: true,
    addEventListener: vi.fn((k: string, f: () => void) => {
      listeners[k] = f;
    }),
    removeEventListener: vi.fn(),
  };
  vi.stubGlobal('matchMedia', () => media);
  const request = vi.spyOn(window, 'requestAnimationFrame');
  const ctx = { setTransform: vi.fn(), clearRect: vi.fn() };
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
    ctx as unknown as CanvasRenderingContext2D,
  );
  const host = document.createElement('section'),
    canvas = document.createElement('canvas');
  host.append(canvas);
  document.body.append(host);
  vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue({ width: 320, height: 190 } as DOMRect);
  const outline = mountOutline(host, canvas);
  outline.show(null, false, 'COURSE COMING', 1, true);
  expect(paint).toHaveBeenCalled();
  expect(request).not.toHaveBeenCalled();
  expect(canvas.width).toBe(320);
  media.matches = false;
  listeners['change']!();
  expect(request).toHaveBeenCalled();
  outline.stop();
  expect(media.removeEventListener).toHaveBeenCalled();
});
