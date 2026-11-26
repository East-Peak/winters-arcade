import { clamp, holdLaneSteer } from '../game/dynamics';
import type { Control, Race, Rider } from '../game/types';
import { occurrences } from '../track/course';
import { sampleAt } from '../track/query';
import { type Track } from '../track/types';
import type { ScriptId } from './fixtures';

/** A scripted player: a pure function of the race and the road, with nothing remembered. */
export type Script = (race: Race, track: Track) => Control;

/** Where the line-hog rides: over the yellow line, and back over it after every release. */
const OVER_THE_LINE = -1;

export const SCRIPTS: Readonly<Record<ScriptId, Script>> = {
  // Sits left of the yellow line from the end of the feed zone to the finish, whatever the
  // ref does: every release is followed by the next offence until the third bust is a DQ.
  'line-hog': (race, track) => {
    const me = race.riders[0] as Rider;
    const { curvature } = sampleAt(track, me.s);
    const target = me.s < (occurrences(track.course, 'feed')[0]?.end ?? 0) ? 1.8 : OVER_THE_LINE;
    return {
      steer: clamp((target - me.d) * 3 + holdLaneSteer(me.v, curvature), -1, 1),
      action: false,
    };
  },
};
