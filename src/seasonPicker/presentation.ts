import type { Race } from './calendar';
import type { CourseRing } from '../courseRing/courseRing';
import { raceState } from './state';

/** Shared copy for the plate, canvas label and painted banner. */
export function racePresentation(race: Race, ring: Pick<CourseRing, 'shape'> | null) {
  const playable = raceState(race) === 'playable';
  const badge =
    race.group === 'tutorial'
      ? 'TUTORIAL'
      : race.group === 'bring-it-back'
        ? 'BRING IT BACK'
        : playable
          ? 'PLAYABLE'
          : 'COURSE COMING';
  return {
    banner: playable ? null : badge,
    badge,
    place: [race.place, race.promoter].filter(Boolean).join(' · '),
    tags: [
      race.kind === 'criterium' ? 'CRIT' : (race.kind?.toUpperCase() ?? 'RACE'),
      ...(ring?.shape && ring.shape !== 'loop'
        ? [ring.shape.replaceAll('-', ' ').toUpperCase()]
        : []),
    ],
  };
}

/** Keep the rotated ribbon inside the canvas, below the shape's center. */
export function bannerLayout(width: number, height: number) {
  return {
    width: width * 0.86,
    height: height > 250 ? 46 : 30,
    x: width / 2,
    y: height * 0.76,
    angle: -0.055,
  };
}
