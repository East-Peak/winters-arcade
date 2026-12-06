import profile from '../../data/course-profile.json';
import type { RiderProfile } from '../../game/roster';
import { buildTrack } from '../../track/build';
import { trackConfig } from '../../track/courses';
import type { CoursePoint, Track } from '../../track/types';

/**
 * The league's two size parameters, as the lab can ride them today.
 *
 * The game ships one field (six riders) and one-lap courses. Both are about to change, so a league
 * run names its field size and lap count and everything downstream takes them from there. Until
 * the game has its own bigger field, a larger one is made here by riding the computer riders
 * again under new ids; when it has, this is the one function to point at it.
 */
export function fieldOf(roster: RiderProfile[], size: number | undefined): RiderProfile[] {
  if (size === undefined || size === roster.length) return roster;
  if (!Number.isInteger(size)) throw new RangeError('field: the size must be a whole number');
  if (size < 2) throw new RangeError('field: a race needs at least 2 riders');
  if (size < roster.length) {
    const kept = roster.slice(0, size);
    const grid = [...kept].sort((a, b) => a.slot - b.slot);
    return kept.map((r) => ({ ...r, slot: grid.indexOf(r) }));
  }
  const computer = roster.slice(1);
  const out = [...roster];
  for (let i = 0; out.length < size; i++) {
    const base = computer[i % computer.length] as RiderProfile;
    const copy = 2 + Math.floor(i / computer.length);
    out.push({ ...base, id: `${base.id}-${copy}`, slot: out.length });
  }
  return out;
}

const relapped = new Map<string, Track>();

/**
 * The same course ridden `laps` times. A course that is not a closed loop refuses (the track
 * builder's own error): the league never invents a road.
 */
export function lapsOf(track: Track, laps: number | undefined): Track {
  if (laps === undefined || laps === track.course.laps) return track;
  const key = `${track.course.id}:${laps}:${track.course.tactics === true}`;
  let built = relapped.get(key);
  if (!built) {
    const config = trackConfig(track.course.id);
    built = buildTrack(profile.points as readonly CoursePoint[], {
      ...config,
      course: { ...track.course, laps },
    });
    relapped.set(key, built);
  }
  return built;
}
