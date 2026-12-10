// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
const gpu = vi.hoisted(() => ({
  info: { render: { calls: 2, triangles: 50 } },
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
import { Box3, Mesh, Vector3, type Scene, type PerspectiveCamera } from 'three';
import { rigForAspect } from './camera';
import { createRacerPreview } from './racerPreview';
import { DEFAULT_RACER, randomizeRacer, saveRacer, loadRacer } from './playerAppearance';
import { PlayerRider } from './playerRider';
it.each([
  [DEFAULT_RACER, false],
  [randomizeRacer(42), false],
  [DEFAULT_RACER, true],
] as const)(
  'renders and turns without changing saved cosmetics or the race, then releases resources',
  (racer, frozen) => {
    vi.clearAllMocks();
    const before = JSON.stringify(racer);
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
    Object.defineProperties(canvas, { clientWidth: { value: 540 }, clientHeight: { value: 520 } });
    const p = createRacerPreview(canvas, frozen);
    p.update(racer);
    tick(1000);
    const front = (gpu.render.mock.lastCall![1] as PerspectiveCamera).position.clone();
    tick(1100);
    expect((gpu.render.mock.lastCall![1] as PerspectiveCamera).position.equals(front)).toBe(frozen);
    expect(gpu.render).toHaveBeenCalled();
    expect(canvas.dataset).toMatchObject({ drawn: '1', calls: '2', triangles: '50' });
    const [scene, camera] = gpu.render.mock.lastCall! as [Scene, PerspectiveCamera];
    const bounds = new Box3();
    scene.traverseVisible((node) => {
      if (node instanceof Mesh) bounds.expandByObject(node);
    });
    camera.updateMatrixWorld();
    const projected = new Box3();
    for (const x of [bounds.min.x, bounds.max.x])
      for (const y of [bounds.min.y, bounds.max.y])
        for (const z of [bounds.min.z, bounds.max.z])
          projected.expandByPoint(new Vector3(x, y, z).project(camera));
    expect(projected.max.y - projected.min.y).toBeGreaterThan(1.4);
    expect(projected.min.x).toBeGreaterThan(-1);
    expect(projected.max.x).toBeLessThan(1);
    expect(projected.min.y).toBeGreaterThan(-1);
    expect(projected.max.y).toBeLessThan(1);
    p.view('rear');
    p.update(racer);
    tick(1200);
    const center = bounds.getCenter(new Vector3());
    const rig = rigForAspect(window.innerWidth / window.innerHeight, window.innerHeight);
    expect(camera.position.x).toBeCloseTo(center.x);
    expect(camera.position.z).toBeGreaterThan(center.z);
    expect((camera.position.y - center.y) / (camera.position.z - center.z)).toBeCloseTo(
      (rig.height - center.y) / rig.back,
    );
    expect(JSON.stringify(racer)).toBe(before);
    localStorage.clear();
    expect(saveRacer(racer)).toBe(true);
    expect(loadRacer()).toEqual(JSON.parse(before));
    const player = new PlayerRider('round', 'toy');
    const race = player.update(loadRacer(), 'berkeley');
    expect(race.root.quaternion.toArray()).toEqual([0, 0, 0, 1]);
    expect(race.lean.quaternion.toArray()).toEqual([0, 0, 0, 1]);
    expect(scene.children).not.toContain(race.root);
    p.dispose();
    expect(race.root.quaternion.toArray()).toEqual([0, 0, 0, 1]);
    player.dispose();
    p.dispose();
    tick(1300);
    expect(cancel).toHaveBeenCalledWith(7);
    expect(disconnect).toHaveBeenCalledTimes(1);
    expect(gpu.dispose).toHaveBeenCalledTimes(1);
    expect(gpu.forceContextLoss).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
  },
);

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
