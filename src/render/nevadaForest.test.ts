import { expect, it } from 'vitest';
import { InstancedMesh } from 'three';
import { buildNevadaForest } from './nevadaForest';
import type { TerrainField } from './terrainField';

it('instances dense trees by spatial tile with shared geometry and terrain-seated roots', () => {
  const trees = Array.from({ length: 100 }, (_, i) => ({
    kind: 'sierraConifer' as const,
    x: (i % 10) * 10,
    z: Math.floor(i / 10) * 10,
    y: 0,
    s: 0,
    scale: 1,
    yaw: 0,
    variant: 0 as const,
  }));
  const field = {
    bounds: { minX: 0, minZ: 0, maxX: 100, maxZ: 100 },
    heightAt: () => 4,
    probe: () => ({ distance: 20, roadY: 4, s: 0 }),
    within: () => false,
  } satisfies TerrainField;
  const group = buildNevadaForest(trees, field);
  expect(group.children).toHaveLength(1);
  const mesh = group.children[0] as InstancedMesh;
  expect(mesh).toBeInstanceOf(InstancedMesh);
  expect(mesh.count).toBe(100);
  expect(mesh.userData.far).toBe(true);
  expect(mesh.geometry.getAttribute('position').count / 3).toBeLessThanOrEqual(80);
  expect(mesh.instanceMatrix.array[13]).toBeCloseTo(3.96);
  expect(mesh.boundingSphere?.radius).toBeGreaterThan(60);
});

it('exposes the whole instance cell to fog culling, not the shared tree at the origin', async () => {
  const { cullingSphere } = await import('./cull');
  const { BoxGeometry, MeshBasicMaterial, Matrix4 } = await import('three');
  const mesh = new InstancedMesh(new BoxGeometry(2, 2, 2), new MeshBasicMaterial(), 2);
  mesh.setMatrixAt(0, new Matrix4().makeTranslation(1000, 0, 0));
  mesh.setMatrixAt(1, new Matrix4().makeTranslation(1100, 0, 0));
  const sphere = cullingSphere(mesh)!;
  expect(sphere.center.x).toBeCloseTo(1050);
  expect(sphere.radius).toBeGreaterThan(50);
});
