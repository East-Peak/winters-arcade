// The course as the checks know it: whatever the page publishes on its ?probe object
// (window.__winters.course), and nothing read out of the source. A check that finds the
// course missing or any number in it not finite throws, so it fails instead of passing
// against NaN.
//
// What this cannot catch: the page builds that course from the same occurrences() the HUD and
// the rules read (src/game/probe.ts), so a wrong mark in the course data, or in how occurrences
// are laid out over laps, is wrong in the page and in the check alike. The checks prove the page
// agrees with itself and that no number is missing; src/track and src/game tests prove the course.

/** How close to a KOM the HUD's KOM/FINISH flip is too close to call, metres. */
const FLIP_MARGIN = 30;

const finite = (n) => typeof n === 'number' && Number.isFinite(n);

function need(ok, what) {
  if (!ok) throw new Error(`probe course: ${what}`);
}

/** The published course, validated; throws an Error saying what is missing or not finite. */
export function courseFromProbe(probe) {
  const course = probe?.course;
  need(course && typeof course === 'object', 'the probe publishes no course');
  need(Number.isInteger(course.laps) && course.laps >= 1, 'laps is not a whole number >= 1');
  need(finite(course.lapLength) && course.lapLength > 0, 'lapLength is not finite');
  need(finite(course.raceDistance) && course.raceDistance > 0, 'raceDistance is not finite');
  const list = (name, keys) => {
    const rows = course[name];
    need(
      Array.isArray(rows) &&
        rows.length > 0 &&
        rows.every((r) => keys.every((k) => finite(r?.[k]))),
      `${name} is missing, empty, or has a mark that is not finite`,
    );
  };
  list('feeds', ['start', 'handUp', 'end']);
  list('koms', ['at']);
  need(finite(course.finish?.at), 'finish is missing or not finite');
  need(Array.isArray(course.kites), 'kites is missing');
  need(
    course.kites.every((k) => finite(k?.at)),
    'kites has a mark that is not finite',
  );
  return course;
}

/** Race distance of the first KOM. */
export function firstKomAt(course) {
  return course.koms[0].at;
}

/** The climb card shows as the rider passes the end of the first feed zone; a race starts this far short of it, metres. */
const CARD_SEEK_SHORT = 12;

/** Where to start a race (?s=) so the climb card shows on cue. */
export function climbCardSeekAt(course) {
  return course.feeds[0].end - CARD_SEEK_SHORT;
}

/** How far past the end of the first feed zone the climb sample is taken, metres. */
const CLIMB_SAMPLE_AFTER_FEED = 200;

/** Race distance at which to sample the HUD on the climb: a stretch past the first feed zone. */
export function climbSampleFrom(course) {
  return course.feeds[0].end + CLIMB_SAMPLE_AFTER_FEED;
}

/**
 * What the road-ahead distance should read at race distance `s`: KOM while a KOM is still
 * ahead, FINISH after the last; null within a few metres of a KOM, where it may be either.
 */
export function expectedDistanceLabel(course, s) {
  if (course.koms.some((k) => Math.abs(s - k.at) <= FLIP_MARGIN)) return null;
  return course.koms.some((k) => k.at > s) ? 'KOM' : 'FINISH';
}
