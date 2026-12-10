// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
const gpu = vi.hoisted(() => ({
  setPixelRatio: vi.fn(),
  setSize: vi.fn(),
  render: vi.fn(),
  dispose: vi.fn(),
  forceContextLoss: vi.fn(),
}));
vi.mock('three', async (original) => ({
  ...(await original<typeof import('three')>()),
  WebGLRenderer: class {
    constructor() {
      return gpu;
    }
  },
}));
import { createRacerPreview } from './racerPreview';
import { DEFAULT_RACER, randomizeRacer } from './playerAppearance';
it('renders, resizes, pedals and releases the frame, observer and GPU on close', () => {
  let tick: FrameRequestCallback = () => {};
  const cancel = vi.fn();
  const disconnect = vi.fn();
  vi.stubGlobal(
    'requestAnimationFrame',
    vi.fn((callback: FrameRequestCallback) => {
      tick = callback;
      return 7;
    }),
  );
  vi.stubGlobal('cancelAnimationFrame', cancel);
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect = disconnect;
    },
  );
  const canvas = document.createElement('canvas');
  const p = createRacerPreview(canvas);
  p.update(DEFAULT_RACER);
  tick(1000);
  tick(1100);
  expect(gpu.render).toHaveBeenCalled();
  p.view('rear');
  p.update(randomizeRacer(7));
  tick(1200);
  p.dispose();
  p.dispose();
  tick(1300);
  expect(cancel).toHaveBeenCalledWith(7);
  expect(disconnect).toHaveBeenCalledTimes(1);
  expect(gpu.dispose).toHaveBeenCalledTimes(1);
  expect(gpu.forceContextLoss).toHaveBeenCalledTimes(1);
  vi.unstubAllGlobals();
});

it('releases the GPU if preview setup fails after renderer creation', () => {
  vi.clearAllMocks();
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor() {
        throw Error('observer unavailable');
      }
    },
  );
  expect(() => createRacerPreview(document.createElement('canvas'))).toThrow(
    'observer unavailable',
  );
  expect(gpu.dispose).toHaveBeenCalledTimes(1);
  expect(gpu.forceContextLoss).toHaveBeenCalledTimes(1);
  vi.unstubAllGlobals();
});
