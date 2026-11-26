import { SLICE_COURSE } from './courses/slice';
import type { TrackConfig } from './types';

/** The slice's track: geometry settings, and the (frozen) course it is laid out for. */
export const DEFAULT_TRACK_CONFIG: TrackConfig = Object.freeze({
  step: 5,
  roadWidth: 7,
  course: SLICE_COURSE,
});
