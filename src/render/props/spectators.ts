import type { Vec3 } from '../meshBuilder';
import type { PropSpec } from './propHarness';
import { PROP, SHIRTS } from './propPalette';
import { BOX_FACES, PropBuilder, slab, solid, tube } from './propKit';

export const SPECTATOR_POSES = ['standing', 'armsUp', 'leaning'] as const;
export type SpectatorPose = (typeof SPECTATOR_POSES)[number];

/** Shoulders and hands for each pose: [shoulder, elbow, hand], left side (x < 0); the right mirrors it. */
const ARMS: Record<SpectatorPose, [Vec3, Vec3, Vec3]> = {
  standing: [
    [-0.24, 1.42, 0],
    [-0.27, 1.12, 0.02],
    [-0.27, 0.85, 0.08],
  ],
  armsUp: [
    [-0.24, 1.42, 0],
    [-0.38, 1.72, 0],
    [-0.46, 2.0, 0],
  ],
  leaning: [
    [-0.24, 1.38, 0.26],
    [-0.25, 1.15, 0.5],
    [-0.2, 1.1, 0.62],
  ],
};

/**
 * A spectator, 1.75 m tall, facing +z, in one of three poses and one of six shirt colors
 * (`shirt` is an index into SHIRTS; trousers, skin tone and hair follow it so a crowd varies).
 */
export function spectator(b: PropBuilder, pose: SpectatorPose, shirt: number): void {
  const k = ((shirt % SHIRTS.length) + SHIRTS.length) % SHIRTS.length;
  const top = SHIRTS[k] as number;
  const trousers = k % 2 === 0 ? PROP.jeans : PROP.shorts;
  const skin = k % 3 === 2 ? PROP.skinDark : PROP.skin;
  const hair = k % 3 === 0 ? PROP.hair : k % 3 === 1 ? 0x6b4a2c : 0xa8864f;
  const lean = pose === 'leaning' ? 0.22 : 0;

  for (const x of [-0.1, 0.1])
    slab(b, [x - 0.07, 0, -0.08], [x + 0.07, 0.86, 0.08], trousers, true);
  // torso: leaning pitches the shoulders forward over the hips
  solid(
    b,
    [
      [-0.2, 0.85, -0.11],
      [0.2, 0.85, -0.11],
      [0.2, 1.45, -0.11 + lean],
      [-0.2, 1.45, -0.11 + lean],
      [-0.2, 0.85, 0.11],
      [0.2, 0.85, 0.11],
      [0.2, 1.45, 0.11 + lean],
      [-0.2, 1.45, 0.11 + lean],
    ],
    BOX_FACES,
    top,
    { hideBottom: true },
  );
  // head and hair (hair covers the crown and the back)
  const dz = lean + (pose === 'leaning' ? 0.08 : 0);
  const dy = pose === 'leaning' ? -0.04 : 0;
  slab(b, [-0.1, 1.5 + dy, -0.11 + dz], [0.1, 1.74 + dy, 0.11 + dz], skin, true);
  slab(b, [-0.11, 1.68 + dy, -0.12 + dz], [0.11, 1.75 + dy, 0.06 + dz], hair, true);
  const [shoulder, elbow, hand] = ARMS[pose];
  for (const s of [-1, 1]) {
    const mirror = (p: Vec3): Vec3 => [s * -p[0], p[1], p[2]];
    tube(b, mirror(shoulder), mirror(elbow), 0.05, top);
    tube(b, mirror(elbow), mirror(hand), 0.04, skin);
  }
}

const family = 'spectator';
export const spectatorProps: PropSpec[] = [
  {
    id: 'spectator:standing',
    family,
    budget: 90,
    size: [0.61, 1.75, 0.23],
    build: (b) => spectator(b, 'standing', 0),
  },
  {
    id: 'spectator:armsUp',
    family,
    budget: 90,
    size: [0.98, 2.01, 0.23],
    build: (b) => spectator(b, 'armsUp', 2),
  },
  {
    id: 'spectator:leaning',
    family,
    budget: 90,
    size: [0.59, 1.71, 0.74],
    build: (b) => spectator(b, 'leaning', 5),
  },
];
