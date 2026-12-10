import { describe, expect, it } from 'vitest';
import { Box3, Vector3 } from 'three';
import { MODEL_ENTRIES, MODEL_CAMERAS, frameModel, modelsEnabled } from './modelSheetPlan';

describe('model sheet plan', () => {
  it('requires the existing development/probe gate', () => {
    expect(modelsEnabled(new URLSearchParams('models'), false)).toBe(false);
    expect(modelsEnabled(new URLSearchParams('models&probe'), false)).toBe(true);
    expect(modelsEnabled(new URLSearchParams('models'), true)).toBe(true);
    expect(modelsEnabled(new URLSearchParams('probe'), true)).toBe(false);
  });
  it('has unique safe paths and all required views and rider poses', () => {
    expect(new Set(MODEL_ENTRIES.map((m) => m.id)).size).toBe(MODEL_ENTRIES.length);
    expect(MODEL_ENTRIES.every((m) => /^[a-z0-9-]+$/.test(m.id))).toBe(true);
    expect(MODEL_CAMERAS.map((c) => c.id)).toEqual([
      'front',
      'rear',
      'left',
      'right',
      'front-three-quarter',
      'rear-three-quarter',
      'top',
    ]);
    for (const lod of ['near', 'far'])
      for (const grip of ['hoods', 'drops'])
        for (const style of ['toy', 'pro']) {
          const poses = MODEL_ENTRIES.filter(
            (m) => m.id.startsWith(`racer-${lod}-${grip}-`) && (m.style ?? 'toy') === style,
          );
          expect(poses.map((m) => m.crank)).toEqual([0, 120, 240]);
        }
    expect(MODEL_ENTRIES.some((m) => m.id === 'roadside-cyclist-generic')).toBe(true);
  });
  it('fits every box corner at every aspect and camera, including top', () => {
    const box = new Box3(new Vector3(-2, -0.1, -3), new Vector3(1, 4, 2));
    for (const aspect of [0.6, 1.4, 2])
      for (const view of MODEL_CAMERAS) {
        const f = frameModel(box, view.direction, aspect);
        const forward = f.target.clone().sub(f.position).normalize();
        const right = forward.clone().cross(f.up).normalize();
        const up = right.clone().cross(forward).normalize();
        expect(right.length()).toBeCloseTo(1);
        for (const x of [box.min.x, box.max.x])
          for (const y of [box.min.y, box.max.y])
            for (const z of [box.min.z, box.max.z]) {
              const p = new Vector3(x, y, z).sub(f.target);
              expect(Math.abs(p.dot(right))).toBeLessThan(f.halfHeight * aspect);
              expect(Math.abs(p.dot(up))).toBeLessThan(f.halfHeight);
            }
      }
  });
  it('rejects empty bounds and invalid aspect ratios', () => {
    expect(() => frameModel(new Box3(), [0, 0, 1], 1.4)).toThrow();
    expect(() => frameModel(new Box3(new Vector3(), new Vector3(1, 1, 1)), [0, 0, 1], 0)).toThrow();
  });
});

it('only offers assembly closeups where the component is present', async () => {
  const { viewsFor } = await import('./modelSheetPlan');
  expect(viewsFor(MODEL_ENTRIES.find((m) => m.id === 'cassette')!)).toEqual(
    MODEL_CAMERAS.map((c) => c.id),
  );
  expect(viewsFor(MODEL_ENTRIES[0]!)).toContain('saddle-hips-low');
  expect(viewsFor(MODEL_ENTRIES.find((m) => m.id === 'head-tube')!)).toContain('fork-head-tube');
});

it('includes standing, sprint and tuck riders in both LODs for the saddle-contact review', () => {
  for (const lod of ['near', 'far'])
    for (const pose of ['standing', 'sprint', 'tuck'])
      expect(MODEL_ENTRIES.some((m) => m.id === `racer-${lod}-${pose}-120`)).toBe(true);
});
