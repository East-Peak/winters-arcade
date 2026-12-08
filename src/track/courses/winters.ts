import { freezeCourse, type CourseDefinition } from '../course';
import type { WindOption } from '../../sim/wind';
import type { SectorConfig } from '../types';
import type { WildData } from '../wild';

/**
 * The whole Winters lap, a circuit that closes on its start: the start in town, Winters Rd south across the flats, Allendale, Timm, the
 * corner-4 T onto Cantelow, the feed zone, the Cantelow climb and descent, Pleasants Valley, and
 * Putah Creek Rd to the line, 50 m past the canal bridge, at the school. About 6,000 game metres
 * for 40.1 km of road. The line stands 460 m short of town: a race of N laps is N-1 whole laps and
 * then the road to the line, and every lap but the last rides on past it into town.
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

/**
 * The wild cards (B3): the surprise prime stands somewhere in one of these stretches (lap metres),
 * drawn by length; the musette's weights are 6, 3 and 1 in ten. Every stretch keeps off the climb
 * (2600 to 3400), outside the last 600 m (the line is 5540, so 4940), 400 m or more from the set
 * primes (1200 and 4700), 30 m off any pad, and at least 300 m after the start so its bell can ring. The
 * course test computes all of that from these numbers.
 */
const WINTERS_WILD: WildData = {
  surprise: [
    // Timm, the long straight before the corner-4 pad (2050): clear of the first prime's 400 m.
    { from: 1650, to: 1950 },
    // The descent's run-out: past the second row of bales (ends 4200), before the valley prime's 400 m.
    { from: 4220, to: 4300 },
    // The descent between its two rows of bales (3750 and 3960). The valley and the creek road are
    // closed to it now: the line is 5540, so the last 600 m begin at 4940, and the second prime's
    // 400 m run to 5100. (This replaces the stretch 5120 to 5380, which lay inside the last 600 m.)
    { from: 3790, to: 3920 },
  ],
  musette: { one: 6, legs: 3, two: 1 },
};

/**
 * How far a cup keeps from a prime, game metres. (The launch pads and the primes are course
 * pieces now: ask the course, never a copy of its numbers.)
 */
export const WINTERS_PLAN = {
  primeClear: 150,
} as const;

const winters: CourseDefinition = {
  id: 'winters',
  labels: {
    stage: 'The full lap · Winters Rd to Putah Creek',
    blurb:
      'Town to the line: the flats, the feed zone, Cantelow, Pleasants Valley. About four minutes. {riders} riders. One referee.',
    // The whole race over two and three laps, as the lab's bot rides them (src/lab/wintersLaps.test.ts pins the words to its times): 8:00 and 12:13, with the finish line at 5,540 m (they were 8:34 and 12:55 with it at 5,985).
    choice: {
      name: 'THE FULL LAP',
      length: 'about 4 minutes',
      longer: { 2: 'about 8 minutes', 3: 'about 12 minutes' },
    },
    event: { id: 'winters', name: 'WINTERS', variant: 'FULL LAP' },
    card: { name: 'CANTELOW', facts: '5 MI · KOM' },
  },
  // A rolling start on the promenade out of town: fresh legs, not yet at race speed.
  start: { speed: 12, leaderS: 26, rowGap: 3.4, legs: 1 },
  // The first 300 m teach the yellow line before the ref starts counting; the feed zone is far
  // down the road (two thirds of the way round) and does not hold the lesson open.
  lesson: { freeUntil: 300, quietUntil: 300 },
  laps: 1,
  // A circuit: the lap closes on the start in town. The stretch the game began with is held as it is.
  loop: { hold: [SLICE_AT, SLICE_AT + 2000] },
  // The help for a rider off the wheel is full until the feed zone ends, fades to nothing at the KOM.
  taper: { fullUntil: { piece: 'feed', mark: 'end' }, zeroAt: { piece: 'summit' } },
  winds: WINTERS_WINDS,
  wild: WINTERS_WILD,
  tactics: true,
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
    // Putah Creek Rd east along the creek, over the canal, past the line (5540) and on to town.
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
    // Eight cups, each a gamble (spec B3: six, and two added by ruling 5 to close the 20 s gaps). `d` is metres right of the yellow line; the lane runs 0 to
    // 3.5. Windward is judged against the prevailing southwesterly on the real road at that place:
    // a cross wind toward the right makes the yellow-line side the exposed one, toward the left the
    // outside edge. The planned primes (WINTERS_PLAN) and the pads are kept clear, and the cups break
    // up the long stretches between the other things to decide.
    // Windward: the road runs southeast and the wind pushes left, so the outside edge is exposed.
    { kind: 'cup', id: 'cup-flats-1', at: 260, d: 2.9 },
    // A launch pad on the opening flats: a boost lit here lasts half as long again.
    { kind: 'pad', id: 'pad-flats', from: 450, to: 550 },
    // Added (ruling 5): between the first pad and the first prime's bell, a 450 m stretch that took over 20 s.
    { kind: 'cup', id: 'cup-flats-4', at: 800, d: 2.9 },
    // Prime one: the opening flats, once the bunch has settled.
    { kind: 'prime', id: 'prime-flats', at: 1200 },
    // Windward: Timm, the same cross wind, the outside edge.
    { kind: 'cup', id: 'cup-flats-2', at: 1500, d: 2.8 },
    // The yellow line: 0.3 m from it on Timm, where the road is empty and the line is easy to take.
    { kind: 'cup', id: 'cup-flats-3', at: 1800, d: 0.3 },
    // The corner-4 exit, onto Cantelow.
    { kind: 'pad', id: 'pad-corner', from: 2050, to: 2150 },
    // The feed zone and the Cantelow climb, as the slice has them.
    { kind: 'feed', id: 'feed', start: 2300, handUp: 2450, end: 2600 },
    // The foot of Cantelow, after the feed. 40 m past the first plan (2600-2700) so the Rookie's
    // early attack, at 2720, sits on it: at 2600 no rider's script came within reach of any pad.
    { kind: 'pad', id: 'pad-cantelow', from: 2640, to: 2740 },
    // Windward: the climb's first turn sends the wind toward the right, so the yellow-line side is exposed.
    { kind: 'cup', id: 'cup-1', at: 2900, d: 0.7 },
    // The yellow line, on the climb.
    { kind: 'cup', id: 'cup-2', at: 3150, d: 0.3 },
    { kind: 'kom', id: 'summit', at: 3400, label: 'KOM · CANTELOW' },
    // Hay bales line the outside of the two big descent sweeps.
    { kind: 'bales', id: 'bales-1', from: 3520, to: 3750, side: 1 },
    { kind: 'bales', id: 'bales-2', from: 3960, to: 4200, side: -1 },
    // Prime two: Pleasants Valley, with the kilometre kite still ahead.
    { kind: 'prime', id: 'prime-valley', at: 4700 },
    // The yellow line, up the valley, after the second prime (moved from 5150 to 4950 with the added cup below).
    { kind: 'cup', id: 'cup-valley-1', at: 4950, d: 0.3 },
    // Added (ruling 5): 4700 to 5585 was two 20 s gaps in the northerly with one cup in the middle.
    { kind: 'cup', id: 'cup-valley-2', at: 5290, d: 0.3 },
    // 400 m out (fifteen seconds), which is what "1 km to go" feels like on this compressed course.
    { kind: 'kite', id: 'kite', at: 5140 },
    // On Putah Creek Rd, 50 m past the Putah South Canal bridge (5490), at the school. The road goes on
    // 460 m to town and closes the loop: every lap crosses the line here and only the last stops.
    { kind: 'finish', id: 'finish', at: 5540 },
  ],
};

export const WINTERS_COURSE: CourseDefinition = freezeCourse(winters);
