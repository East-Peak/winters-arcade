import { MeshBasicMaterial } from 'three';
import { describe, expect, it } from 'vitest';
import { enableMotion, motionMaterial, useMotion } from './motionMaterial';

describe('the motion material is not compiled for the first frame', () => {
  it('waits for enableMotion, then every waiting mesh takes it', () => {
    const plain = new MeshBasicMaterial();
    const a = { material: plain as unknown };
    const b = { material: plain as unknown };
    useMotion(a);
    useMotion(b);
    expect(a.material).toBe(plain);
    enableMotion();
    expect(a.material).toBe(motionMaterial());
    expect(b.material).toBe(motionMaterial());
    // After that, a mesh takes it at once.
    const c = { material: plain as unknown };
    useMotion(c);
    expect(c.material).toBe(motionMaterial());
  });
});

it('drives crowd reactions along the road regardless of a roadside or head-on camera', async () => {
  const { setRoadMotion, motionUniforms } = await import('./motionMaterial');
  const { loadTrack, toWorld } = await import('../track');
  const track = loadTrack('slice');
  const point = toWorld(track, 120, 1);
  setRoadMotion(track, 120, 1, 3);
  expect(motionUniforms.uPlayer.value.toArray()).toEqual([point.x, point.y, point.z, 3]);
  expect(motionUniforms.uForward.value.x).toBeCloseTo(Math.sin(point.heading));
  expect(motionUniforms.uForward.value.y).toBeCloseTo(-Math.cos(point.heading));
});
