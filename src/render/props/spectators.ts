import type { PropSpec } from './propHarness';
import { brokenBikeRider } from '../brokenBike';
import { person } from './person';
import type { PropBuilder } from './propKit';

export const SPECTATOR_POSES = [
  'standing',
  'clapping',
  'cheering',
  'cheeringBoth',
  'leaning',
] as const;
export type SpectatorPose = (typeof SPECTATOR_POSES)[number];

/**
 * A spectator: the roadside person (person.ts), the riders' own body standing up in one of five poses
 * and one of six shirts; the feed-zone handlers are the same person.
 */
export function spectator(
  b: PropBuilder,
  pose: SpectatorPose,
  shirt: number,
  lowDetail = false,
): void {
  person(b, pose, shirt, { reacts: 'cheer', lowDetail });
}

const family = 'spectator';
// Sizes are of the person the prop sheet stands at the origin: his place makes him slim and short.
export const spectatorProps: PropSpec[] = [
  {
    id: 'spectator:standing',
    family,
    budget: 1700,
    size: [0.83, 2.66, 0.56],
    build: (b) => spectator(b, 'standing', 0),
  },
  {
    id: 'spectator:clapping',
    family,
    budget: 1700,
    size: [0.71, 2.66, 0.84],
    build: (b) => spectator(b, 'clapping', 2),
  },
  {
    id: 'spectator:cheering',
    family,
    budget: 1700,
    size: [0.95, 2.81, 0.63],
    build: (b) => spectator(b, 'cheering', 4),
  },
  {
    id: 'spectator:cheeringBoth',
    family,
    budget: 1700,
    size: [1.2, 2.81, 0.62],
    build: (b) => spectator(b, 'cheeringBoth', 6),
  },
  {
    id: 'spectator:leaning',
    family,
    budget: 1700,
    size: [1.31, 2.39, 1.15],
    build: (b) => spectator(b, 'leaning', 8),
  },
  {
    // A one-off, for the prop sheet: the rider on the descent with his bike snapped in two.
    id: 'brokenBikeRider',
    family,
    budget: 5500,
    size: [3.95, 3.64, 1.24],
    build: (b) => brokenBikeRider(b),
  },
];
