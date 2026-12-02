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
    budget: 780,
    size: [1.12, 3.12, 0.69],
    build: (b) => spectator(b, 'standing', 0),
  },
  {
    id: 'spectator:clapping',
    family,
    budget: 780,
    size: [0.86, 2.98, 1.12],
    build: (b) => spectator(b, 'clapping', 2),
  },
  {
    id: 'spectator:cheering',
    family,
    budget: 780,
    size: [1.25, 3.38, 0.73],
    build: (b) => spectator(b, 'cheering', 4),
  },
  {
    id: 'spectator:cheeringBoth',
    family,
    budget: 780,
    size: [1.56, 3.38, 0.71],
    build: (b) => spectator(b, 'cheeringBoth', 6),
  },
  {
    id: 'spectator:leaning',
    family,
    budget: 780,
    size: [1.27, 2.88, 1.04],
    build: (b) => spectator(b, 'leaning', 8),
  },
  {
    // A one-off, for the prop sheet: the rider on the descent with his bike snapped in two.
    id: 'brokenBikeRider',
    family,
    budget: 3600,
    size: [4.88, 3.53, 1.21],
    build: (b) => brokenBikeRider(b),
  },
];
