import { finishLine, occurrences, raceDistance, type CourseDefinition } from '../track/course';
import type { Track } from '../track/types';
import type { Race, Rider } from './types';

/**
 * What the ?probe page publishes for the automated checks (window.__winters). Pure, so the
 * shape is tested here and `main.ts` only hands it the race. The course is read off the same
 * `occurrences()` the HUD uses: a check against it cannot catch a bug in those occurrences,
 * only that the page and the check agree on where things are.
 */

/** The course as the checks need it: set pieces in race distance. */
export function probeCourse(track: Track) {
  const { course } = track;
  const line = finishLine(course);
  return {
    laps: course.laps,
    lapLength: track.length,
    raceDistance: raceDistance(course),
    feeds: occurrences(course, 'feed').map((f) => ({
      id: f.occurrence,
      start: f.start,
      handUp: f.handUp,
      end: f.end,
    })),
    koms: occurrences(course, 'kom').map((k) => ({ id: k.occurrence, at: k.at })),
    kites: occurrences(course, 'kite').map((k) => ({ id: k.occurrence, at: k.at })),
    finish: { id: line.occurrence, at: line.at },
  };
}

/**
 * Has this rider been handed the bottle of the feed zone they are at (or last passed)? A rider
 * not yet at the first zone is asked about the first.
 */
export function bottleNow(r: Rider, course: CourseDefinition): boolean {
  const feeds = occurrences(course, 'feed');
  const at = feeds.filter((f) => f.start <= r.s).pop() ?? feeds[0];
  return at !== undefined && r.bottlesTaken.includes(at.occurrence);
}

/**
 * The probe object. Riders' `s` is race distance; each pickup's `s` is where the cup stands
 * along one lap (a lap position).
 */
export function probeState(
  mode: string,
  race: Race,
  track: Track,
  course: ReturnType<typeof probeCourse>,
  /** Which screen the game is on: finer than `mode`, which stays title, racing or over. */
  screen: string = mode,
  /** The audio engine is holding the music back (the pause menu, or a hidden page). */
  audioPaused = false,
) {
  const player = race.riders[0];
  return {
    mode,
    time: race.time,
    s: player?.s ?? 0,
    d: player?.d ?? 0,
    busts: player?.penalty.busts ?? 0,
    phase: race.phase,
    action: race.action,
    course,
    moto: { s: race.moto.s, d: race.moto.d, watching: race.moto.watching },
    pickups: race.pickups.map((p) => ({ s: p.s, d: p.d, taken: p.taken })),
    riders: race.riders.map((r) => ({
      id: r.profile.id,
      s: r.s,
      d: r.d,
      v: r.v,
      legs: r.effort.legs,
      boosts: r.effort.matches,
      boosting: r.effort.attackTimeLeft > 0,
      stack: r.effort.stack,
      pushing: r.pushing,
      easing: r.easing,
      windUp: r.windUp,
      draft: r.draft,
      offRoad: r.offRoad,
      held: r.holdCap !== null,
      bottleTaken: bottleNow(r, track.course),
      bottlesTaken: r.bottlesTaken,
      finishTime: r.finishTime,
    })),
    screen,
    /** The pause menu is up: `mode` still says racing, and `time` stands still. */
    paused: screen === 'paused',
    audioPaused,
    /** Which course the page is on: the checks look for the one they asked for. */
    courseId: track.course.id,
  };
}
