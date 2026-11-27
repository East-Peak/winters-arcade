import { finishLine, occurrences } from '../track/course';
import { courseDefinition } from '../track/courses';

/**
 * The slice's marks by their old names, for tests that stage a race at the hand-up, the
 * summit or the line. Tests only (it lives in src/test): the game asks the course for set pieces.
 */
const feed = occurrences(courseDefinition('slice'), 'feed')[0]!;
export const SLICE_MARKS = {
  feedStart: feed.start,
  feedHandUp: feed.handUp,
  feedEnd: feed.end,
  summit: occurrences(courseDefinition('slice'), 'kom')[0]!.at,
  kite: occurrences(courseDefinition('slice'), 'kite')[0]!.at,
  finish: finishLine(courseDefinition('slice')).at,
} as const;
