import game from '../../../courses-src/berkeley-hills/out/game.json';
import road from '../../../courses-src/berkeley-hills/out/road.json';
import type { WindOption } from '../../sim/wind';
import {
  freezeCourse,
  type CourseDefinition,
  type Lake,
  type Landmark,
  type SetPiece,
} from '../course';
import type { CoursePoint, SectorConfig } from '../types';

/**
 * The Berkeley Hills Road Race, a circuit that closes on its start. The road, the sectors and the
 * set pieces are what the course compiler wrote (`npm run course:draft berkeley-hills`): this file
 * adds only what a route cannot say, the start, the winds and how long a race takes. The finish
 * stands at the top of Papa Bear, 1,360 m short of the lap line, so a race of N laps climbs Papa
 * Bear N times and ends at its top.
 */
export const BERKELEY_ROAD: readonly CoursePoint[] = road.points;

/**
 * The winds a race here can have. Ten years of hourly weather around April 17, eight to one
 * (the course sheet, `npm run course:sheet berkeley-hills`): the wind comes from the southwest
 * in six race hours of ten and from the northern quarter in two, so most of the lap is ridden
 * in a crosswind. The strengths are the game's own, set for how the race rides.
 */
const BERKELEY_WINDS: readonly WindOption[] = [
  { wind: { from: 225, speed: 4 }, weight: 6 },
  { wind: { from: 225, speed: 7 }, weight: 2 },
  { wind: { from: 0, speed: 4 }, weight: 2 },
];

const berkeley: CourseDefinition = {
  id: 'berkeley',
  labels: {
    stage: game.stage,
    blurb: game.blurb,
    // Times as the lab's bot rides them (src/lab/berkeleyLaps.test.ts pins the words to its times).
    choice: {
      name: 'BERKELEY HILLS',
      length: 'about 3 minutes',
      longer: { 2: 'about 6 minutes', 3: 'about 10 minutes' },
    },
    card: game.card,
    about: game.about,
  },
  // A rolling start on San Pablo Dam Road: fresh legs, not yet at race speed.
  start: { speed: 12, leaderS: 26, rowGap: 3.4, legs: 1 },
  lesson: { freeUntil: 300, quietUntil: 300 },
  // Two laps is the race: about six minutes, Papa Bear twice.
  laps: 2,
  loop: {},
  // The help for a rider off the wheel is full until the feed zone ends, fades to nothing at the line.
  taper: { fullUntil: { piece: 'feed', mark: 'end' }, zeroAt: { piece: 'finish' } },
  winds: BERKELEY_WINDS,
  tactics: true,
  ...(game.decisive && { decisive: game.decisive as Landmark }),
  sectors: game.sectors as readonly SectorConfig[],
  pieces: game.pieces as readonly SetPiece[],
  // San Pablo and Briones Reservoirs, from the map outlines (course.json `water`).
  water: game.water as unknown as readonly Lake[],
};

export const BERKELEY_COURSE: CourseDefinition = freezeCourse(berkeley);
