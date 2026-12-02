import type { PropSpec } from './propHarness';
import { brokenBikeRider } from '../brokenBike';
import { person } from './person';
import type { PropBuilder } from './propKit';

export const SPECTATOR_POSES = ['standing', 'armsUp', 'leaning'] as const;
export type SpectatorPose = (typeof SPECTATOR_POSES)[number];

/**
 * A spectator, about 2.9 m tall (the riders' figure standing up, at the riders' world scale), facing +z, in one of three poses and one of six shirt colors: the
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
    size: [1.16, 2.89, 0.74],
    build: (b) => spectator(b, 'standing', 0),
  },
  {
    id: 'spectator:armsUp',
    family,
    budget: 240,
    size: [1.78, 3.19, 0.74],
    build: (b) => spectator(b, 'armsUp', 2),
  },
  {
    id: 'spectator:leaning',
    family,
    budget: 240,
    size: [1.12, 2.93, 1.5],
    build: (b) => spectator(b, 'leaning', 5),
  },
  {
    // A one-off, for the prop sheet: the rider on the descent with his bike snapped in two.
    id: 'brokenBikeRider',
    family,
    budget: 900,
    size: [4.88, 2.96, 1.0],
    build: (b) => brokenBikeRider(b),
  },
];
