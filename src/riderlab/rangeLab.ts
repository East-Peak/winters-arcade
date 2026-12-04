import { Box3, type Group, Mesh, MeshLambertMaterial, type Object3D } from 'three';
import { DEFAULT_STYLE } from '../render/look';
import { PROP_LIBRARY } from '../render/props/index';
import { PropBuilder } from '../render/props/propKit';
import { plantSmooth, SCALED_FLAT, SMOOTH_PROPS } from '../render/props/smoothProps';
import { PERSON_SCALE } from '../render/personBody';
import { photoMaterial } from '../render/photoMaterial';
import { material } from '../render/riderRound';
import { motionMaterial, setMotion } from '../render/motionMaterial';

/** The props of the range road, in the order the lab shows them (`items=a,b` picks others). */
export const RANGE_PROPS = [
  'paddlePost',
  'mileMarker',
  'countyShield',
  'curveAdvisory:right',
  'cattleCrossing',
];

/**
 * Stands the props side by side, 2 m apart, as the world draws them (flat things in the flat material, smooth
 * ones through the figures), starting at x = 3; returns where each stands.
 */
export function rangeLab(
  scene: Object3D | Group,
  ids: readonly string[],
  watch = false,
  turn = 0,
): { id: string; x: number }[] {
  const flat = new MeshLambertMaterial({ vertexColors: true, flatShading: true });
  let x = 3;
  const placed: { id: string; x: number }[] = [];
  for (const item of ids) {
    // `cattle:red#1`: a placement's variant after the id (a cow's pose: 1 grazing).
    const [id = item, variant] = item.split('#');
    const b = new PropBuilder();
    if (id in SMOOTH_PROPS) {
      b.at([0, 0, 0], 0, () =>
        plantSmooth(
          b,
          {
            prop: id,
            x: 0,
            y: 0,
            z: 0,
            yaw: 0,
            s: 0,
            lateral: 0,
            ...(variant === undefined ? {} : { variant: Number(variant) }),
          },
          [],
        ),
      );
    } else {
      const spec = PROP_LIBRARY.find((p) => p.id === id);
      if (!spec) throw new RangeError(`no prop ${id}`);
      b.at([0, 0, 0], 0, () => spec.build(b), SCALED_FLAT.has(id) ? PERSON_SCALE : 1);
    }
    const group = new Mesh(b.buildBase(), flat);
    const smooth = b.bakeFigures();
    const parts: Object3D[] = [group];
    if (smooth) {
      parts.push(
        new Mesh(
          smooth,
          smooth.hasAttribute('photoPos')
            ? photoMaterial()
            : watch && smooth.hasAttribute('motion')
              ? motionMaterial()
              : material(DEFAULT_STYLE),
        ),
      );
    }
    const box = new Box3().setFromObject(group);
    const width = Math.max(1, box.max.x - box.min.x, smooth ? 4 : 0);
    for (const part of parts) {
      part.position.x = x + width / 2;
      part.rotation.y = turn;
      scene.add(part);
    }
    placed.push({ id, x: x + width / 2 });
    x += width + 1.5;
  }
  // The rider is ten metres ahead of the line the props stand on, coming up to them: the cows turn to look.
  if (watch) setMotion(0, 0, 0, 10, 0, -1);
  return placed;
}
