import { freezeCourse, type CourseDefinition } from '../course';
import type { WindOption } from '../../sim/wind';
import type { SectorConfig } from '../types';

/**
 * The whole Winters lap, one time round (the loop is not asked to close until a course has more
 * than one lap): the start in town, Winters Rd south across the flats, Allendale, Timm, the
 * corner-4 T onto Cantelow, the feed zone, the Cantelow climb and descent, Pleasants Valley, and
 * Putah Creek Rd to the line. About 6,000 game metres for 40.1 km of road.
 *
 * The feed, climb and descent sectors are the slice's, with the same real-to-game mapping (the
 * part of the lap the game began with rides the same), moved down the road by SLICE_AT.
 */
const SLICE_AT = 2300;

const flat = (over: Partial<SectorConfig> & Pick<SectorConfig, 'name'>): SectorConfig => ({
  gameStart: 0,
  gameEnd: 0,
  realStartM: 0,
  realEndM: 0,
  turnScale: 1.0,
  maxCurvature: 1 / 40,
  gradeScale: 1.5,
  maxGrade: 0.06,
  musicLift: 0,
  ...over,
});

/**
 * The winds a race on the full lap can have (compass degrees it blows from, metres per second).
 * The prevailing summer wind is the southwesterly; the strong one is the same wind on a bad day;
 * the northerly is the other common Central Valley wind. To be confirmed with a local: this table
 * is the one place to change it.
 */
const WINTERS_WINDS: readonly WindOption[] = [
  { wind: { from: 225, speed: 4 }, weight: 6 },
  { wind: { from: 225, speed: 7 }, weight: 2 },
  { wind: { from: 0, speed: 4 }, weight: 2 },
];

const winters: CourseDefinition = {
  id: 'winters',
  labels: {
    stage: 'The full lap · Winters Rd to Putah Creek',
    blurb:
      'Town to the line: the flats, the feed zone, Cantelow, Pleasants Valley. About four minutes. Six riders. One referee.',
    choice: { name: 'THE FULL LAP', length: 'about 4 minutes' },
    card: { name: 'CANTELOW', facts: '5 MI · KOM' },
  },
  // A rolling start on the promenade out of town: fresh legs, not yet at race speed.
  start: { speed: 12, leaderS: 26, rowGap: 3.4, legs: 1 },
  // The first 300 m teach the yellow line before the ref starts counting; the feed zone is far
  // down the road (two thirds of the way round) and does not hold the lesson open.
  lesson: { freeUntil: 300, quietUntil: 300 },
  laps: 1,
  winds: WINTERS_WINDS,
  sectors: [
    // Winters Rd south: the long flat, parallel to the interstate.
    flat({
      name: 'winters-rd',
      gameStart: 0,
      gameEnd: 1100,
      realStartM: 0,
      realEndM: 7500,
      maxCurvature: 1 / 60,
    }),
    // Left onto Allendale, left again onto Timm: two corners, the road long and straight between.
    flat({ name: 'allendale', gameStart: 1100, gameEnd: 1400, realStartM: 7500, realEndM: 9800 }),
    flat({ name: 'timm', gameStart: 1400, gameEnd: 2000, realStartM: 9800, realEndM: 14100 }),
    // The corner-4 T onto Cantelow, and the road in to the feed zone.
    flat({
      name: 'cantelow-foot',
      gameStart: 2000,
      gameEnd: 2300,
      realStartM: 14100,
      realEndM: 15611,
    }),
    {
      name: 'feed',
      gameStart: SLICE_AT,
      gameEnd: SLICE_AT + 300,
      realStartM: 15611,
      realEndM: 15933,
      turnScale: 1.0,
      maxCurvature: 1 / 60,
      gradeScale: 1.5,
      maxGrade: 0.06,
      musicLift: 0,
    },
    {
      name: 'climb',
      gameStart: SLICE_AT + 300,
      gameEnd: SLICE_AT + 1100,
      realStartM: 15933,
      realEndM: 22531,
      turnScale: 0.5,
      maxCurvature: 1 / 35,
      gradeScale: 3.2,
      maxGrade: 0.16,
      musicLift: 0,
    },
    {
      name: 'descent',
      gameStart: SLICE_AT + 1100,
      gameEnd: SLICE_AT + 2000,
      realStartM: 22531,
      realEndM: 24140,
      turnScale: 1.0,
      maxCurvature: 1 / 70,
      gradeScale: 1.5,
      maxGrade: 0.16,
      musicLift: 2,
    },
    // Pleasants Valley north: a gently rolling road up the valley.
    flat({
      name: 'pleasants-valley',
      gameStart: 4300,
      gameEnd: 5200,
      realStartM: 24140,
      realEndM: 32500,
      maxCurvature: 1 / 60,
    }),
    // Putah Creek Rd east along the creek, over the canal, to the line.
    flat({
      name: 'putah-creek',
      gameStart: 5200,
      gameEnd: 6000,
      realStartM: 32500,
      realEndM: 40100,
      maxCurvature: 1 / 60,
    }),
  ],
  pieces: [
    // The flats: a cup about every 340 m, which is about every fifteen seconds at race speed.
    { kind: 'cup', id: 'cup-flats-1', at: 320, d: 1.4 },
    { kind: 'cup', id: 'cup-flats-2', at: 660, d: 2.5 },
    { kind: 'cup', id: 'cup-flats-3', at: 1000, d: 1.0 },
    { kind: 'cup', id: 'cup-flats-4', at: 1340, d: 2.3 },
    { kind: 'cup', id: 'cup-flats-5', at: 1680, d: 1.2 },
    { kind: 'cup', id: 'cup-flats-6', at: 2020, d: 2.6 },
    // The feed zone and the Cantelow climb, as the slice has them.
    { kind: 'feed', id: 'feed', start: 2300, handUp: 2450, end: 2600 },
    { kind: 'cup', id: 'cup-1', at: 2730, d: 2.6 },
    { kind: 'cup', id: 'cup-2', at: 3060, d: 0.9 },
    { kind: 'cup', id: 'cup-3', at: 3285, d: 2.2 },
    { kind: 'kom', id: 'summit', at: 3400, label: 'KOM · CANTELOW' },
    // Hay bales line the outside of the two big descent sweeps.
    { kind: 'bales', id: 'bales-1', from: 3520, to: 3750, side: 1 },
    { kind: 'bales', id: 'bales-2', from: 3960, to: 4200, side: -1 },
    { kind: 'cup', id: 'cup-4', at: 3860, d: 1.0 },
    { kind: 'cup', id: 'cup-5', at: 4070, d: 2.7 },
    // Pleasants Valley and Putah Creek: the same rhythm to the line.
    { kind: 'cup', id: 'cup-valley-1', at: 4420, d: 1.6 },
    { kind: 'cup', id: 'cup-valley-2', at: 4760, d: 2.4 },
    { kind: 'cup', id: 'cup-valley-3', at: 5100, d: 1.1 },
    { kind: 'cup', id: 'cup-creek-1', at: 5400, d: 2.2 },
    // Fifteen seconds out, which is what "1 km to go" feels like on this compressed course.
    { kind: 'kite', id: 'kite', at: 5585 },
    { kind: 'cup', id: 'cup-creek-2', at: 5560, d: 1.0 },
    { kind: 'cup', id: 'cup-creek-3', at: 5770, d: 2.7 },
    { kind: 'finish', id: 'finish', at: 5985 },
  ],
};

export const WINTERS_COURSE: CourseDefinition = freezeCourse(winters);
