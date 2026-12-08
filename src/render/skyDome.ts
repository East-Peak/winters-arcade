import {
  BackSide,
  Color,
  Float32BufferAttribute,
  Mesh,
  MeshBasicMaterial,
  SphereGeometry,
} from 'three';
import { PALETTE } from './palette';

/**
 * The sky: a dome of vertex colors round the camera, cream at the horizon through a pale wash to blue
 * overhead. Only the half above the horizon: below it the dome was the horizon color throughout, which is
 * what the scene is cleared to, and drawing it cost a pass over every pixel under the horizon.
 */
export function skyDome(): Mesh {
  const geometry = new SphereGeometry(900, 16, 4, 0, Math.PI * 2, 0, Math.PI / 2);
  const top = new Color(PALETTE.skyTop);
  const horizon = new Color(PALETTE.skyHorizon);
  const wash = new Color(PALETTE.skyWash);
  const position = geometry.getAttribute('position');
  const colors: number[] = [];
  const c = new Color();
  for (let i = 0; i < position.count; i++) {
    const height = Math.max(0, position.getY(i) / 900);
    // Cream haze at the horizon, through a pale wash, to hot blue overhead.
    if (height < 0.1) c.copy(horizon).lerp(wash, height / 0.1);
    else c.copy(wash).lerp(top, Math.min(1, (height - 0.1) / 0.3));
    colors.push(c.r, c.g, c.b);
  }
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  const mesh = new Mesh(
    geometry,
    new MeshBasicMaterial({ vertexColors: true, side: BackSide, fog: false, depthWrite: false }),
  );
  mesh.renderOrder = -1;
  return mesh;
}
