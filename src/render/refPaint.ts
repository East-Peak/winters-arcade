import { BufferAttribute, BufferGeometry, Mesh, MeshBasicMaterial } from 'three';
import { toWorld } from '../track/query';
import type { Track } from '../track/types';
import { PAINT_LIFT } from './roadMesh';
import type { FrameView } from './view';

export function refBeacon(state: NonNullable<FrameView['ref']>['state']): number {
  return { WATCHING: 0xff3344, APPROACHING: 0xffbf36, CLEAR: 0x54eea2 }[state];
}

/** Six meters of the existing double yellow paint, following the road's curves and grade. */
export function createRefPaint() {
  const positions = new BufferAttribute(new Float32Array(144 * 3), 3);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', positions);
  const material = new MeshBasicMaterial({
    color: refBeacon('WATCHING'),
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  });
  const mesh = new Mesh(geometry, material);
  mesh.name = 'ref-danger-paint';
  mesh.visible = false;
  // Just 48 triangles, always at the player; no stale bounds when the patch moves.
  mesh.frustumCulled = false;
  return {
    mesh,
    update(track: Track, at: number, danger: boolean) {
      mesh.visible = danger;
      if (!danger) return;
      let index = 0;
      for (const [left, right] of [
        [-0.22, -0.08],
        [0.08, 0.22],
      ] as const) {
        for (let i = 0; i < 12; i++) {
          const s = at - 3 + i * 0.5;
          for (const [along, d] of [
            [s, left],
            [s, right],
            [s + 0.5, left],
            [s, right],
            [s + 0.5, right],
            [s + 0.5, left],
          ]) {
            const p = toWorld(track, along!, d!);
            positions.setXYZ(index++, p.x, p.y + PAINT_LIFT + 0.002, p.z);
          }
        }
      }
      positions.needsUpdate = true;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
