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
export function spectator(b: PropBuilder, pose: SpectatorPose, shirt: number): void {
  person(b, pose, shirt, { reacts: 'cheer' });
}

const family = 'spectator';
export const spectatorProps: PropSpec[] = [
  {
    id: 'spectator:standing',
    family,
    budget: 1700,
    size: [1.0, 2.99, 0.61],
    build: (b) => spectator(b, 'standing', 0),
  },
  {
    id: 'spectator:clapping',
    family,
    budget: 1700,
    size: [0.95, 2.88, 0.94],
    build: (b) => spectator(b, 'clapping', 2),
  },
  {
    id: 'spectator:cheering',
    family,
    budget: 1700,
    size: [1.14, 3.17, 0.68],
    build: (b) => spectator(b, 'cheering', 4),
  },
  {
    id: 'spectator:cheeringBoth',
    family,
    budget: 1700,
    size: [1.41, 3.17, 0.68],
    build: (b) => spectator(b, 'cheeringBoth', 6),
  },
  {
    id: 'spectator:leaning',
    family,
    budget: 1700,
    size: [1.1, 2.78, 1.07],
    build: (b) => spectator(b, 'leaning', 8),
  },
  {
    // A one-off, for the prop sheet: the rider on the descent with his bike snapped in two.
    id: 'brokenBikeRider',
    family,
    budget: 5500,
    size: [4.31, 3.52, 1.23],
    build: (b) => brokenBikeRider(b),
  },
];
