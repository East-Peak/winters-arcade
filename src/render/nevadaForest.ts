import { Group, InstancedMesh, Matrix4, MeshLambertMaterial, Quaternion, Vector3 } from 'three';
import { MeshBuilder } from './meshBuilder';
import { addTree } from './trees';
import { surfaceAt } from './terrainMesh';
import type { TerrainField } from './terrainField';
import type { PlannedTree } from './treePlan';

/** One low-poly conifer geometry, instanced in spatial cells; no distance swaps or per-tree calls. */
export function buildNevadaForest(trees: readonly PlannedTree[], field: TerrainField): Group {
  const group = new Group();
  group.name = 'nevada-forest';
  const b = new MeshBuilder();
  addTree(b, 'sierraConifer', [0, 0, 0], 1, 0, 0);
  const geometry = b.build();
  const material = new MeshLambertMaterial({ vertexColors: true });
  const tiles = new Map<string, PlannedTree[]>();
  for (const tree of trees) {
    const key = `${Math.floor(tree.x / 128)}|${Math.floor(tree.z / 128)}`;
    const row = tiles.get(key) ?? [];
    row.push(tree);
    tiles.set(key, row);
  }
  const matrix = new Matrix4(),
    rotation = new Quaternion(),
    up = new Vector3(0, 1, 0);
  for (const row of tiles.values()) {
    const mesh = new InstancedMesh(geometry, material, row.length);
    mesh.name = 'nevada-conifers';
    mesh.userData.far = true;
    row.forEach((tree, i) => {
      rotation.setFromAxisAngle(up, tree.yaw);
      matrix.compose(
        new Vector3(tree.x, surfaceAt(field, tree.x, tree.z) - 0.04, tree.z),
        rotation,
        new Vector3(tree.scale, tree.scale, tree.scale),
      );
      mesh.setMatrixAt(i, matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
    group.add(mesh);
  }
  return group;
}
