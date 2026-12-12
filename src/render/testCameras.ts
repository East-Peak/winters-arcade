import { edgeAt } from './widthPlacement';
import { toWorld } from '../track/query';
import type { Track } from '../track/types';
import type { CameraPose } from './camera';

/** Dev-only survey cameras, placed relative to the player so the bunch stays in shot. */
export const TEST_CAMERAS = [
  'side',
  'front',
  'heli',
  'low',
  'wide',
  'street-left',
  'street-right',
] as const;
export type TestCamera = (typeof TEST_CAMERAS)[number];

/**
 * Where a survey camera sits and looks, a pure function of the player's place on the road:
 * `side` beside the road looking across it (the bunch passes left to right), `front` ahead of
 * the bunch looking back, `heli` high overhead behind and to one side, `low` a hand above the
 * tarmac by the player's rear wheel looking up the bunch.
 */
export function testCameraPose(
  track: Track,
  camera: TestCamera,
  s: number,
  lateral: number,
): CameraPose {
  if (camera === 'street-left' || camera === 'street-right') {
    const center = toWorld(track, s, 0),
      eye = toWorld(track, s - 8, 0);
    const target = toWorld(track, s, camera === 'street-left' ? -13 : 13);
    return {
      position: { x: eye.x, y: eye.y + 6, z: eye.z },
      target: { x: target.x, y: center.y + 5, z: target.z },
      fov: 60,
    };
  }
  const p = toWorld(track, s, lateral);
  const { heading } = p;
  const fx = Math.sin(heading);
  const fz = -Math.cos(heading);
  const rx = Math.cos(heading);
  const rz = Math.sin(heading);
  const at = (back: number, side: number, up: number) => ({
    x: p.x - fx * back + rx * side,
    y: p.y + up,
    z: p.z - fz * back + rz * side,
  });
  switch (camera) {
    case 'side':
      return {
        position: at(0, edgeAt(track, s, 1) + 5 + Math.max(0, lateral), 1.1),
        target: at(-3, 0, 1),
        fov: 40,
      };
    case 'front':
      return { position: at(-18, 0, 1.6), target: at(2, 0, 1), fov: 45 };
    case 'heli':
      return { position: at(9, 9, 22), target: at(-3, 0, 0), fov: 50 };
    case 'wide':
      return { position: at(45, 38, 70), target: at(-70, -10, 0), fov: 62 };
    case 'low':
      return { position: at(2.4, 0.9, 0.4), target: at(-9, 0, 1), fov: 70 };
  }
}
