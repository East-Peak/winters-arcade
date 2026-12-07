import { CALM } from '../../sim/wind';
import { freezeCourse, type CourseDefinition } from '../course';

/**
 * The Cantelow slice: feed zone, climb to the KOM, descent to the line, one lap.
 * Sector bounds are game metres; the real metres are where each stretch sits on the loop.
 */
const slice: CourseDefinition = {
  id: 'slice',
  labels: {
    stage: 'Stage 1 · Cantelow',
    blurb: 'Feed zone to the foot of the descent. Ninety seconds. {riders} riders. One referee.',
    choice: { name: 'CANTELOW', length: 'ninety seconds' },
    card: { name: 'CANTELOW', facts: '5 MI · KOM' },
  },
  // The slice starts ten miles into the race: nobody arrives at the feed zone fresh.
  // That is what makes the bottle worth steering for.
  start: { speed: 17, leaderS: 26, rowGap: 3.4, legs: 0.75 },
  // The feed zone is a free lesson: no bust before its end (300); "sitting in" waits for the
  // hand-up window to pass (hand-up 150 plus the window's half length, 25).
  lesson: { freeUntil: 300, quietUntil: 175 },
  laps: 1,
  // No wind on the slice: its races must never change.
  winds: [{ wind: CALM, weight: 1 }],
  sectors: [
    {
      name: 'feed',
      gameStart: 0,
      gameEnd: 300,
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
      gameStart: 300,
      gameEnd: 1100,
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
      gameStart: 1100,
      gameEnd: 2000,
      realStartM: 22531,
      realEndM: 24140,
      turnScale: 1.0,
      maxCurvature: 1 / 70,
      gradeScale: 1.5,
      maxGrade: 0.16,
      // The descent is a whole tone up.
      musicLift: 2,
    },
  ],
  pieces: [
    { kind: 'feed', id: 'feed', start: 0, handUp: 150, end: 300 },
    { kind: 'kom', id: 'summit', at: 1100, label: 'KOM · CANTELOW' },
    // Fifteen seconds out on this compressed course, which is what "1 km to go" feels like.
    { kind: 'kite', id: 'kite', at: 1585 },
    { kind: 'finish', id: 'finish', at: 1985 },
    { kind: 'cup', id: 'cup-1', at: 430, d: 2.6 },
    { kind: 'cup', id: 'cup-2', at: 760, d: 0.9 },
    { kind: 'cup', id: 'cup-3', at: 985, d: 2.2 },
    // Added for the twelve-rider release (balance): with five cups removing them cost the competent bot 9.0
    // points of win rate; with this one on the descent, where the boosts have been spent, it costs more.
    { kind: 'cup', id: 'cup-4', at: 1450, d: 2.4 },
    { kind: 'cup', id: 'cup-5', at: 1560, d: 1.0 },
    { kind: 'cup', id: 'cup-6', at: 1770, d: 2.7 },
    // Hay bales line the outside of the two big descent sweeps.
    { kind: 'bales', id: 'bales-1', from: 1220, to: 1450, side: 1 },
    { kind: 'bales', id: 'bales-2', from: 1660, to: 1900, side: -1 },
  ],
};

export const SLICE_COURSE: CourseDefinition = freezeCourse(slice);
