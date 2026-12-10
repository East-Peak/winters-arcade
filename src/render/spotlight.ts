import { Camera, Vector3 } from 'three';
export interface SpotlightBox {
  left: number;
  top: number;
  width: number;
  height: number;
}
/** World point to viewport CSS pixels, independent of the drawing resolution. */
export function projectSpotlight(
  camera: Camera,
  point: Vector3,
  canvas: SpotlightBox,
): SpotlightBox | null {
  const p = point.clone().project(camera);
  if (p.z < -1 || p.z > 1 || Math.abs(p.x) > 1 || Math.abs(p.y) > 1) return null;
  return {
    left: canvas.left + ((p.x + 1) * canvas.width) / 2 - 60,
    top: canvas.top + ((1 - p.y) * canvas.height) / 2 - 60,
    width: 120,
    height: 120,
  };
}
