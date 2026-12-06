// Which course a browser check plays, and how every page load asks for it. The page remembers a
// ?course= pick, but a check names it on each load so it never depends on what an earlier load
// left behind: a check on the full lap stays on the full lap through every reload and restart.
//   node scripts/check-mobile.mjs --course slice      (or CHECK_COURSE=slice)

const args = process.argv.slice(2);
const named = args.includes('--course') ? args[args.indexOf('--course') + 1] : undefined;

/** The course under check: the full lap unless told otherwise. */
export const CHECK_COURSE = named ?? process.env.CHECK_COURSE ?? 'winters';

/** `?probe&play` -> `?probe&play&course=winters` */
/**
 * `CHECK_WIND=225:7` (from degrees : metres per second) pins the wind of every page load, so a
 * played run can be made in the prevailing wind or the strong one; without it the page draws its own.
 */
const CHECK_WIND = process.env.CHECK_WIND;
/** `CHECK_FIELD=20` (or `6`) plays every page load with that field (`?field=`); without it, the game's twelve. */
const CHECK_FIELD = process.env.CHECK_FIELD;
/** How many riders the checks should expect on the road: the field asked for, else the game's default twelve. */
export const CHECK_FIELD_SIZE = Number(CHECK_FIELD) || 12;
export const forCourse = (query) =>
  `${query}&course=${CHECK_COURSE}${CHECK_WIND ? `&wind=${CHECK_WIND}` : ''}${CHECK_FIELD ? `&field=${CHECK_FIELD}` : ''}`;
