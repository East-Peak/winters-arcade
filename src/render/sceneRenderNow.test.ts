// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { createRace } from '../game/race';
import { loadTrack } from '../track';
import { GameScene } from './scene';

const draws = vi.hoisted(() => ({ count: 0 }));

// jsdom has no WebGL: a stand-in renderer counts draws; the scene is real.
vi.mock('three', async (original) => {
  const three = await original<typeof import('three')>();
  class StubRenderer {
    info = { render: { triangles: 0, calls: 0 } };
    setPixelRatio(): void {}
    setSize(): void {}
    render(): void {
      draws.count += 1;
    }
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

describe('GameScene.renderNow', () => {
  it('draws the scene once more as it stands', () => {
    const scene = new GameScene(document.createElement('canvas'), track, options);
    const before = draws.count;
    scene.renderNow();
    expect(draws.count).toBe(before + 1);
  });

  it('draws nothing while the context is lost', () => {
    const canvas = document.createElement('canvas');
    const scene = new GameScene(canvas, track, options);
    canvas.dispatchEvent(new Event('webglcontextlost', { cancelable: true }));
    const before = draws.count;
    scene.renderNow();
    expect(draws.count).toBe(before);
  });
});
