import { finishLine, occurrences } from '../track/course';
import { SLICE_COURSE } from '../track/courses/slice';

/**
 * The slice's marks by their old names, for tests that stage a race at the hand-up, the
 * summit or the line. Tests only (it lives in src/test): the game asks the course for set pieces.
 */
const feed = occurrences(SLICE_COURSE, 'feed')[0]!;
export const SLICE_MARKS = {
  feedStart: feed.start,
  feedHandUp: feed.handUp,
  feedEnd: feed.end,
  summit: occurrences(SLICE_COURSE, 'kom')[0]!.at,
  kite: occurrences(SLICE_COURSE, 'kite')[0]!.at,
  finish: finishLine(SLICE_COURSE).at,
} as const;
