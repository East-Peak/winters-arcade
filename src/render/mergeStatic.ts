import { BufferGeometry, Float32BufferAttribute, Mesh, type Material, type Object3D } from 'three';

/*
 * The riders and the moto are built from a few dozen small meshes each, most of which never move
 * against their neighbors (a frame's tubes, a wheel's tire and hub, a head's helmet and straps).
 * Each mesh is a draw call, and six riders and a moto were over two thirds of a frame's calls.
 * Meshes flagged `userData.merge` are joined, per parent and per material, into one mesh.
 */

const cache = new Map<string, BufferGeometry>();

/** The geometries joined end to end, vertex data untouched, indices moved on past the ones before. */
function join(geometries: readonly BufferGeometry[]): BufferGeometry {
  const out = new BufferGeometry();
  for (const name of ['position', 'normal', 'color'] as const) {
    const parts = geometries.map((g) => g.getAttribute(name));
    const size = parts[0]!.itemSize;
    const data = new Float32Array(parts.reduce((n, p) => n + p.count * size, 0));
    let at = 0;
    for (const p of parts) {
      data.set(p.array as Float32Array, at);
      at += p.count * size;
    }
    out.setAttribute(name, new Float32BufferAttribute(data, size));
  }
  const indices: number[] = [];
  let base = 0;
  for (const g of geometries) {
    const index = g.index!;
    for (let i = 0; i < index.count; i++) indices.push(index.getX(i) + base);
    base += g.getAttribute('position').count;
  }
  out.setIndex(indices);
  out.computeBoundingSphere();
  return out;
}

const still = (m: Mesh): boolean =>
  m.position.lengthSq() === 0 &&
  m.quaternion.x === 0 &&
  m.quaternion.y === 0 &&
  m.quaternion.z === 0 &&
  m.scale.x === 1 &&
  m.scale.y === 1 &&
  m.scale.z === 1;

/**
 * Joins, under every parent in `root`, the meshes flagged `userData.merge` (and sitting at their
 * parent's origin, unturned) that share a material. Meshes not flagged are left as they are, so a
 * part something finds by name or moves by itself stays a mesh of its own.
 */
export function mergeStatic(root: Object3D, cacheMerged = true): void {
  const parents: Object3D[] = [];
  root.traverse((n) => parents.push(n));
  for (const parent of parents) {
    const groups = new Map<Material, Mesh[]>();
    for (const child of parent.children) {
      if (!(child instanceof Mesh) || child.userData.merge !== true || !still(child)) continue;
      const list = groups.get(child.material as Material) ?? [];
      list.push(child);
      groups.set(child.material as Material, list);
    }
    for (const [material, list] of groups) {
      if (list.length < 2) continue;
      const key = `${material.uuid}|${list.map((m) => m.geometry.uuid).join(',')}`;
      let geometry = cacheMerged ? cache.get(key) : undefined;
      if (!geometry) {
        geometry = join(list.map((m) => m.geometry));
        if (cacheMerged) cache.set(key, geometry);
      }
      const merged = new Mesh(geometry, material);
      merged.userData.merge = true;
      merged.name = 'merged';
      for (const m of list) parent.remove(m);
      parent.add(merged);
    }
  }
}
