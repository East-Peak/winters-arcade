import game from '../../../courses-src/pescadero/out/game.json';
import road from '../../../courses-src/pescadero/out/road.json';
import {
  freezeCourse,
  type CourseDefinition,
  type Lake,
  type Landmark,
  type SetPiece,
} from '../course';
import type { CoursePoint, SectorConfig } from '../types';

/** The compiler owns the road, sectors, set pieces, and summit finish. */
export const PESCADERO_ROAD: readonly CoursePoint[] = road.points;

export const PESCADERO_COURSE: CourseDefinition = freezeCourse({
  id: 'pescadero',
  labels: {
    stage: game.stage,
    blurb: 'Come for the eye bleeding climb, stay for the garlic bread.',
    choice: {
      name: 'PESCADERO',
      length: 'about 3 minutes',
      longer: { 2: 'about 8 minutes', 3: 'about 13 minutes' },
    },
    card: game.card,
    about: game.about,
  },
  start: { speed: 12, leaderS: 26, rowGap: 3.4, legs: 1 },
  lesson: { freeUntil: 300, quietUntil: 300 },
  laps: 2,
  loop: {},
  taper: { fullUntil: { piece: 'feed', mark: 'end' }, zeroAt: { piece: 'finish' } },
  // TODO: tune coastal winds after riding; calm air is the provisional baseline.
  winds: [{ wind: { from: 0, speed: 0 }, weight: 1 }],
  tactics: true,
  decisive: game.decisive as Landmark,
  sectors: game.sectors as readonly SectorConfig[],
  pieces: game.pieces as readonly SetPiece[],
  water: game.water as readonly Lake[],
});
