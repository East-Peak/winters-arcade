import { Mesh, Vector3, type Object3D } from 'three';

export interface Silhouette {
  width: number;
  height: number;
  /** Covered area, in the same units squared. */
  area: number;
}

/**
 * How big a thing looks from a camera looking along `look` (a unit vector; world up is +y): the
 * extent of its outline across and up the screen, and the area it covers, found by rasterizing
 * its triangles on a fine grid. Used to compare models by what a player sees, not by box size.
 */
export function silhouette(objects: readonly Object3D[], look: Vector3, cell = 0.01): Silhouette {
  const right = new Vector3().crossVectors(look, new Vector3(0, 1, 0)).normalize();
  const up = new Vector3().crossVectors(right, look).normalize();
  const tris: number[][] = [];
  const a = new Vector3();
  const flat = (v: Vector3): [number, number] => [v.dot(right), v.dot(up)];
  for (const root of objects) {
    root.updateWorldMatrix(true, true);
    root.traverse((node) => {
      if (!(node instanceof Mesh)) return;
      const g = node.geometry;
      const pos = g.getAttribute('position');
      const index = g.index;
      const count = index ? index.count : pos.count;
      for (let i = 0; i < count; i += 3) {
        const t: number[] = [];
        for (let k = 0; k < 3; k++) {
          a.fromBufferAttribute(pos, index ? index.getX(i + k) : i + k).applyMatrix4(
            node.matrixWorld,
          );
          t.push(...flat(a));
        }
        tris.push(t);
      }
    });
  }
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const t of tris) {
    for (let k = 0; k < 6; k += 2) {
      minX = Math.min(minX, t[k]!);
      maxX = Math.max(maxX, t[k]!);
      minY = Math.min(minY, t[k + 1]!);
      maxY = Math.max(maxY, t[k + 1]!);
    }
  }
  const nx = Math.ceil((maxX - minX) / cell) + 1;
  const ny = Math.ceil((maxY - minY) / cell) + 1;
  const grid = new Uint8Array(nx * ny);
  for (const [x0, y0, x1, y1, x2, y2] of tris as [
    number,
    number,
    number,
    number,
    number,
    number,
  ][]) {
    const lo = Math.max(0, Math.floor((Math.min(x0, x1, x2) - minX) / cell));
    const hi = Math.min(nx - 1, Math.ceil((Math.max(x0, x1, x2) - minX) / cell));
    const lo2 = Math.max(0, Math.floor((Math.min(y0, y1, y2) - minY) / cell));
    const hi2 = Math.min(ny - 1, Math.ceil((Math.max(y0, y1, y2) - minY) / cell));
    const det = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2);
    if (Math.abs(det) < 1e-12) continue;
    for (let j = lo2; j <= hi2; j++) {
      for (let i = lo; i <= hi; i++) {
        const px = minX + (i + 0.5) * cell;
        const py = minY + (j + 0.5) * cell;
        const l1 = ((y1 - y2) * (px - x2) + (x2 - x1) * (py - y2)) / det;
        const l2 = ((y2 - y0) * (px - x2) + (x0 - x2) * (py - y2)) / det;
        if (l1 >= 0 && l2 >= 0 && l1 + l2 <= 1) grid[j * nx + i] = 1;
      }
    }
  }
  let filled = 0;
  for (const v of grid) filled += v;
  return { width: maxX - minX, height: maxY - minY, area: filled * cell * cell };
}
