import { expect, it } from 'vitest';
import { PerspectiveCamera, Vector3 } from 'three';
import { projectSpotlight } from './spotlight';
it('projects a real world point into CSS viewport coordinates, rejecting points behind the camera', () => {
  const camera = new PerspectiveCamera(50, 2, 0.1, 100);
  camera.updateMatrixWorld();
  const canvas = { left: 10, top: 20, width: 800, height: 400 };
  expect(projectSpotlight(camera, new Vector3(0, 0, -10), canvas)).toEqual({
    left: 350,
    top: 160,
    width: 120,
    height: 120,
  });
  expect(projectSpotlight(camera, new Vector3(0, 0, 10), canvas)).toBeNull();
});
