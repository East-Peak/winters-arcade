import {
  BoxGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshLambertMaterial,
  InstancedMesh,
  Matrix4,
  BufferGeometry,
  Float32BufferAttribute,
  MeshBasicMaterial,
  DoubleSide,
} from 'three';
import { centerLine } from '../tutorial/centerLine';
import type { Track } from '../track/types';
import { toWorld } from '../track/query';
import type { Footprint } from './roadside';
const parts = () => [
  { geometry: new BoxGeometry(0.5, 0.08, 0.5), color: 0x292c31, y: 0.04 },
  { geometry: new CylinderGeometry(0.045, 0.22, 0.62, 8), color: 0xff7219, y: 0.39 },
  { geometry: new CylinderGeometry(0.101, 0.134, 0.12, 8, 1, true), color: 0xfff4dc, y: 0.45 },
];
/** Real-world meters; eight sides, rubber base and a reflective white band. */
export function createCone(): Group {
  const root = new Group();
  for (const part of parts()) {
    const mesh = new Mesh(
      part.geometry,
      new MeshLambertMaterial({ color: part.color, flatShading: true }),
    );
    mesh.position.y = part.y;
    root.add(mesh);
  }
  return root;
}
/** Reject an occupied row rather than silently opening a gap in a solid lesson boundary. */
export function planCones(track: Track, occupied: readonly Pick<Footprint, 'x' | 'z' | 'r'>[]) {
  const line = centerLine(track);
  if (!line) return [];
  const cones: (ReturnType<typeof toWorld> & { s: number })[] = [];
  for (let s = line.from; s <= line.to; s += 2) {
    const p = toWorld(track, s, 0);
    if (
      occupied.some((o) => Math.hypot(o.x - p.x, o.z - p.z) < o.r + 0.36) ||
      cones.some((o) => Math.hypot(o.x - p.x, o.z - p.z) < 0.72)
    )
      throw new Error(`Tutorial cone row occupied at ${s}`);
    cones.push({ ...p, s });
  }
  return cones;
}
export function buildTutorialCones(
  track: Track,
  occupied: readonly Pick<Footprint, 'x' | 'z' | 'r'>[],
) {
  const root = new Group();
  root.name = 'tutorial-cones';
  const cones = planCones(track, occupied);
  if (!cones.length) return root;
  for (const part of parts()) {
    const mesh = new InstancedMesh(
      part.geometry,
      new MeshLambertMaterial({ color: part.color, flatShading: true }),
      cones.length,
    );
    cones.forEach((p, i) =>
      mesh.setMatrixAt(i, new Matrix4().makeTranslation(p.x, p.y + part.y, p.z)),
    );
    mesh.computeBoundingSphere();
    root.add(mesh);
  }
  return root;
}
/** A translucent cone of sight from the ref to the practice line; absent in normal races. */
export function createTutorialSight(track: Track) {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(new Float32Array(9), 3));
  const mesh = new Mesh(
    geometry,
    new MeshBasicMaterial({
      color: 0xffbf36,
      opacity: 0.26,
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
    }),
  );
  mesh.name = 'tutorial-ref-sight';
  mesh.visible = false;
  mesh.frustumCulled = false;
  return {
    mesh,
    update(moto: { s: number; d: number; watching: boolean }) {
      const line = centerLine(track),
        s = ((moto.s % track.length) + track.length) % track.length;
      mesh.visible = !!line && moto.watching && s >= line.from - 10 && s <= line.to + 10;
      if (!mesh.visible || !line) return;
      const points = [
        [s, moto.d],
        [Math.max(line.from, s - 6), 0],
        [Math.min(line.to, s + 6), 0],
      ];
      const position = geometry.getAttribute('position');
      points.forEach(([at, d], i) => {
        const p = toWorld(track, at!, d!);
        position.setXYZ(i, p.x, p.y + 0.06, p.z);
      });
      position.needsUpdate = true;
    },
  };
}
