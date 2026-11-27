import { CALM } from '../sim/wind';
import { freezeCourse, type CourseDefinition, type SetPiece } from '../track/course';
import type { SectorConfig, Track, TrackSample } from '../track/types';

/**
 * A synthetic closed loop for tests of anything that crosses a lap seam: a circle with a
 * gently rolling profile that ends exactly where it began, pointing the way it began (a
 * whole turn on). Two sectors, two feed zones and two KOMs on every lap.
 */
const LAP = 400;
const STEP = 5;

const sector = (name: string, from: number, to: number, musicLift: number): SectorConfig => ({
  name,
  gameStart: from,
  gameEnd: to,
  realStartM: from * 10,
  realEndM: to * 10,
  turnScale: 1,
  maxCurvature: 1,
  gradeScale: 1,
  maxGrade: 1,
  musicLift,
});

export function loopCourse(laps: number): CourseDefinition {
  const pieces: SetPiece[] = [
    { kind: 'feed', id: 'feed-a', start: 10, handUp: 40, end: 70 },
    { kind: 'feed', id: 'feed-b', start: 200, handUp: 230, end: 260 },
    { kind: 'kom', id: 'kom-a', at: 120, label: 'KOM A' },
    { kind: 'kom', id: 'kom-b', at: 330, label: 'KOM B' },
    { kind: 'kite', id: 'kite', at: 300 },
    { kind: 'finish', id: 'finish', at: 390 },
    { kind: 'cup', id: 'cup-a', at: 90, d: 1.5 },
    { kind: 'cup', id: 'cup-b', at: 280, d: 2.5 },
    { kind: 'bales', id: 'bales-a', from: 150, to: 190, side: 1 },
  ];
  return freezeCourse({
    id: 'slice',
    labels: {
      stage: 'Test loop',
      blurb: 'A circle.',
      choice: { name: 'LOOP', length: 'a moment' },
      card: { name: 'ROLLING', facts: '1 MI · KOM' },
    },
    start: { speed: 17, leaderS: 26, rowGap: 3.4, legs: 0.75 },
    lesson: { freeUntil: 70, quietUntil: 65 },
    laps,
    winds: [{ wind: CALM, weight: 1 }],
    sectors: [sector('flat', 0, 200, 0), sector('rolling', 200, LAP, 2)],
    pieces,
  });
}

export function loopTrack(laps: number): Track {
  const course = loopCourse(laps);
  const turn = (2 * Math.PI) / LAP;
  const radius = LAP / (2 * Math.PI);
  const rise = 3;
  const samples: TrackSample[] = [];
  for (let s = 0; s <= LAP; s += STEP) {
    const heading = turn * s;
    samples.push({
      s,
      // Heading 0 is north (-z); turning right, so the centre is to the east.
      x: radius * (1 - Math.cos(heading)),
      y: rise * Math.sin(heading),
      z: -radius * Math.sin(heading),
      heading,
      curvature: turn,
      grade: rise * turn * Math.cos(heading),
    });
  }
  return {
    length: LAP,
    step: STEP,
    roadWidth: 7,
    samples,
    realHeadings: samples.map((sample) => sample.heading % (2 * Math.PI)),
    course,
  };
}
