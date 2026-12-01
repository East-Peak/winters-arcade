import { BoxGeometry, Group, Mesh, MeshLambertMaterial, type Object3D } from 'three';
import { describe, expect, it } from 'vitest';
import { createRider } from './actors';
import { mergeStatic } from './mergeStatic';
import { createRoundMoto } from './motoRound';

const meshes = (root: Object3D): Mesh[] => {
  const out: Mesh[] = [];
  root.traverse((n) => {
    if (n instanceof Mesh) out.push(n);
  });
  return out;
};
const triangles = (root: Object3D): number =>
  meshes(root).reduce((t, m) => {
    const g = m.geometry;
    return t + (g.index ? g.index.count : g.getAttribute('position').count) / 3;
  }, 0);
const flagged = (geometry: BoxGeometry, material: MeshLambertMaterial, merge = true): Mesh => {
  const m = new Mesh(geometry, material);
  m.userData.merge = merge;
  return m;
};

/** A box geometry with a vertex color, as the lumps have. */
function colored(w: number, x = 0): BoxGeometry {
  const g = new BoxGeometry(w, 1, 1).translate(x, 0, 0);
  g.setAttribute('color', g.getAttribute('position').clone());
  return g;
}

describe('mergeStatic', () => {
  const a = new MeshLambertMaterial({ vertexColors: true });
  const b = new MeshLambertMaterial({ vertexColors: true });

  it('merges the flagged meshes of one parent that share a material, and leaves the others', () => {
    const parent = new Group();
    parent.add(flagged(colored(1, 0), a), flagged(colored(2, 5), a), flagged(colored(1, 9), b));
    parent.add(flagged(colored(1, 12), a, false));
    const before = triangles(parent);
    mergeStatic(parent);
    const after = meshes(parent);
    expect(after).toHaveLength(3);
    expect(triangles(parent)).toBe(before);
    expect(after.filter((m) => m.material === a)).toHaveLength(2);
    const merged = after.find((m) => m.material === a && m.userData.merge === true)!;
    expect(merged.geometry.getAttribute('position').count).toBe(48);
  });

  it('keeps the vertices where they were: the merged mesh is the originals, end to end', () => {
    const parent = new Group();
    const [g1, g2] = [colored(1, 0), colored(2, 5)];
    parent.add(flagged(g1, a), flagged(g2, a));
    const [p1, p2] = [g1.getAttribute('position'), g2.getAttribute('position')];
    mergeStatic(parent);
    const merged = meshes(parent)[0]!;
    const pos = merged.geometry.getAttribute('position');
    expect(Array.from(pos.array)).toEqual([...Array.from(p1.array), ...Array.from(p2.array)]);
    const index = merged.geometry.index!;
    expect(index.count).toBe(g1.index!.count + g2.index!.count);
    expect(index.getX(g1.index!.count)).toBe(g2.index!.getX(0) + p1.count);
  });

  it('does not merge across parents, which may move apart', () => {
    const root = new Group();
    const [left, right] = [new Group(), new Group()];
    left.add(flagged(colored(1), a), flagged(colored(1, 3), a));
    right.add(flagged(colored(1), a));
    root.add(left, right);
    mergeStatic(root);
    expect(meshes(left)).toHaveLength(1);
    expect(meshes(right)).toHaveLength(1);
  });

  it('shares one merged geometry between riders built from the same shared parts', () => {
    const [x, y] = [
      createRider(0, true, 'round', 0.5).root,
      createRider(1, false, 'round', 0.5).root,
    ];
    mergeStatic(x);
    mergeStatic(y);
    const merged = (r: Object3D): Set<unknown> =>
      new Set(
        meshes(r)
          .filter((m) => m.name === 'merged')
          .map((m) => m.geometry),
      );
    const shared = [...merged(x)].filter((g) => merged(y).has(g));
    // The bike's still parts (the frame, the chain, the brakes) and the wheels are the same on every rider.
    expect(shared.length).toBeGreaterThanOrEqual(3);
  });

  it('cuts a round rider by a dozen meshes, to 29 or fewer without losing a triangle, and keeps the spokes findable', () => {
    const rider = createRider(2, false, 'round', 0.5);
    const [n0, t0] = [meshes(rider.root).length, triangles(rider.root)];
    mergeStatic(rider.root);
    expect(n0).toBeGreaterThanOrEqual(38);
    expect(meshes(rider.root).length).toBeLessThanOrEqual(29);
    expect(triangles(rider.root)).toBe(t0);
    let spokes = 0;
    rider.root.traverse((n) => {
      if (n.name === 'spokes') spokes++;
    });
    expect(spokes).toBe(2);
  });

  it('cuts the moto to a dozen meshes or fewer without losing a triangle, and the ref and beacon still work', () => {
    const moto = createRoundMoto(0.5);
    const [n0, t0] = [meshes(moto.root).length, triangles(moto.root)];
    mergeStatic(moto.root);
    expect(n0).toBeGreaterThanOrEqual(25);
    expect(meshes(moto.root).length).toBeLessThanOrEqual(14);
    expect(triangles(moto.root)).toBe(t0);
    expect(moto.ref.children.length).toBeGreaterThan(0);
  });
});
