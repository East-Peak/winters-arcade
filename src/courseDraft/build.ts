import { buildTrack } from '../track/build';
import { validateCourse } from '../track/course';
import { assertClosedLoop } from '../track/loop';
import type { Track, TrackConfig } from '../track/types';
import type { GameCourseData } from './adapt';
import { sampleGeometry } from './geometry';
import type { RoadFile } from './types';

/** Build compiler output; legacy roads still go through the unchanged track builder. */
export function buildCompiledTrack(
  road: RoadFile,
  game: GameCourseData,
  config: TrackConfig,
): Track {
  if (game.shape === 'point-to-point' && config.course.laps !== 1)
    throw new RangeError('point-to-point races require one pass');
  if (game.shape || game.kind)
    config = {
      ...config,
      course: {
        ...config.course,
        ...(game.shape && { shape: game.shape }),
        ...(game.kind && { kind: game.kind }),
      },
    };
  if (!game.geometry) return buildTrack(road.points, config);
  validateCourse(config.course);
  const sectors = config.course.sectors;
  if (
    sectors.at(-1)?.gameEnd !== game.geometry.length ||
    sectors.some(
      (s, i) =>
        s.gameStart !== (i === 0 ? 0 : sectors[i - 1]!.gameEnd) ||
        s.gameEnd <= s.gameStart ||
        s.realEndM <= s.realStartM,
    )
  ) {
    throw new RangeError('compiled geometry and course sectors disagree');
  }
  if (!(config.step > 0) || !Number.isFinite(config.step))
    throw new RangeError('step must be positive and finite');
  // Keep 1:1 length even when it is not divisible by the requested maximum sample spacing.
  const curvature = Math.max(...game.geometry.pieces.map((piece) => Math.abs(piece.curvature)));
  const spacing = Math.min(config.step, 0.2 / curvature);
  const step = game.geometry.length / Math.ceil(game.geometry.length / spacing);
  const samples = sampleGeometry(game.geometry, road.points, step, sectors);
  const track: Track = {
    length: game.geometry.length,
    step,
    roadWidth: config.roadWidth,
    samples,
    realHeadings: samples.map((s) => s.heading),
    course: config.course,
  };
  assertClosedLoop(track);
  return track;
}
