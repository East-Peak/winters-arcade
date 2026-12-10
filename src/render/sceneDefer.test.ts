// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { createRace } from '../game/race';
import { frameView } from '../game/frame';
import { loadTrack } from '../track';
import { GameScene } from './scene';
import { chooseRacer, DEFAULT_RACER, randomizeRacer, dressRacer } from './playerAppearance';
import { createRider, type RiderActor } from './actors';

// jsdom has no WebGL: a stand-in renderer accepts every call; the scene is real.
vi.mock('three', async (original) => {
  const three = await original<typeof import('three')>();
  class StubRenderer {
    info = { render: { triangles: 0, calls: 0 } };
    setPixelRatio(): void {}
    setSize(): void {}
    render(): void {}
    dispose(): void {}
  }
  return { ...three, WebGLRenderer: StubRenderer };
});

const track = loadTrack('slice');
const race = createRace(track);
const options = {
  riderCount: race.riders.length,
  bales: { lateral: 4.95, spacing: 3, wall: 4.2 },
  font: 'x',
};
const actors = (scene: GameScene): { riders: unknown[]; moto: unknown } =>
  scene as unknown as { riders: unknown[]; moto: unknown };

describe('deferActors', () => {
  it('builds the whole bunch and the ref at once by default', () => {
    const scene = new GameScene(document.createElement('canvas'), track, options);
    expect(actors(scene).riders).toHaveLength(race.riders.length);
    expect(actors(scene).moto).not.toBeNull();
  });

  it('builds no actors before the first frame, renders without them, then adds them', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('requestAnimationFrame', (f: () => void) => setTimeout(f, 16));
    const scene = new GameScene(document.createElement('canvas'), track, {
      ...options,
      deferActors: true,
    });
    expect(actors(scene).riders).toHaveLength(0);
    expect(actors(scene).moto).toBeNull();
    expect(() => scene.render(frameView(race, race, 1, 0, track))).not.toThrow();
    expect(actors(scene).riders).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(100);
    expect(actors(scene).riders).toHaveLength(race.riders.length);
    expect(actors(scene).moto).not.toBeNull();
    expect(() => scene.render(frameView(race, race, 1, 0, track))).not.toThrow();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
});

it('hides unused actors when switching from an experimental field back to twelve', () => {
  const scene = new GameScene(document.createElement('canvas'), track, {
    ...options,
    riderCount: 40,
  });
  const small = frameView(race, race, 1, 0, track);
  const large = {
    ...small,
    riders: Array.from({ length: 40 }, (_, i) => small.riders[i % small.riders.length]!),
  };
  scene.render(large);
  expect(scene.riderModels.filter((m) => m !== 'hidden')).toHaveLength(40);
  scene.render(small);
  expect(scene.riderModels.filter((m) => m !== 'hidden')).toHaveLength(12);
  scene.render(large);
  expect(scene.riderModels.filter((m) => m !== 'hidden')).toHaveLength(40);
});

it('applies RACER cosmetics to a toy player in a 40-rider scene without rebuilding rivals', () => {
  chooseRacer(DEFAULT_RACER);
  const scene = new GameScene(document.createElement('canvas'), track, {
    ...options,
    riderCount: 40,
    look: { res: null, riders: 'round', style: 'toy' },
  });
  const riders = () => (scene as unknown as { riders: RiderActor[] }).riders;
  const rivals = riders().slice(1);
  const first = riders()[0]!;
  const small = frameView(race, race, 1, 0, track);
  const view = {
    ...small,
    riders: Array.from({ length: 40 }, (_, i) => small.riders[i % small.riders.length]!),
  };
  const snapshot = JSON.stringify(race);
  const racer = randomizeRacer(42);
  try {
    scene.render(view);
    chooseRacer(racer);
    scene.render(view);
    expect(riders()[0]).not.toBe(first);
    const { kit, appearance } = dressRacer(racer, track.course.id);
    const expected = createRider(kit, true, 'round', 'toy', appearance);
    expect(riders()[0]!.dressed).toEqual(expected.dressed);
    expect(riders().slice(1)).toEqual(rivals);
    expect(scene.riderModels.filter((m) => m !== 'hidden')).toHaveLength(40);
    expect(JSON.stringify(race)).toBe(snapshot);
  } finally {
    scene.dispose();
    chooseRacer(DEFAULT_RACER);
  }
});
