import type { TrackConfig } from './types';

const config: TrackConfig = {
  step: 5,
  roadWidth: 7,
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
    },
  ],
  landmarks: { feedStart: 0, feedHandUp: 150, feedEnd: 300, summit: 1100, finish: 1985 },
};

/** Frozen so no consumer can mutate the shared defaults; buildTrack copies what it keeps. */
export const DEFAULT_TRACK_CONFIG: TrackConfig = Object.freeze({
  ...config,
  sectors: Object.freeze(config.sectors.map((s) => Object.freeze({ ...s }))),
  landmarks: Object.freeze({ ...config.landmarks }),
});
