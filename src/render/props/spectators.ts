import type { PropSpec } from './propHarness';
import { brokenBikeRider } from '../brokenBike';
import { person } from './person';
import type { PropBuilder } from './propKit';

export const SPECTATOR_POSES = ['standing', 'armsUp', 'leaning'] as const;
export type SpectatorPose = (typeof SPECTATOR_POSES)[number];

/**
 * A spectator, about 1.75 m tall, facing +z, in one of three poses and one of six shirt colors: the
 * one roadside person (person.ts), which the feed-zone handlers are too.
 */
export function spectator(b: PropBuilder, pose: SpectatorPose, shirt: number): void {
  person(b, pose, shirt);
}

const family = 'spectator';
export const spectatorProps: PropSpec[] = [
  {
    id: 'spectator:standing',
    family,
    budget: 240,
    size: [0.62, 1.76, 0.28],
    build: (b) => spectator(b, 'standing', 0),
  },
  {
    id: 'spectator:armsUp',
    family,
    budget: 240,
    size: [0.93, 1.91, 0.28],
    build: (b) => spectator(b, 'armsUp', 2),
  },
  {
    id: 'spectator:leaning',
    family,
    budget: 240,
    size: [0.64, 1.81, 0.77],
    build: (b) => spectator(b, 'leaning', 5),
  },
  {
    // A one-off, for the prop sheet: the rider on the descent with his bike snapped in two.
    id: 'brokenBikeRider',
    family,
    budget: 1500,
    size: [2.73, 1.77, 0.48],
    build: (b) => brokenBikeRider(b),
  },
];
