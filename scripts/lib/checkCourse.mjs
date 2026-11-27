// Which course a browser check plays, and how every page load asks for it. The page remembers a
// ?course= pick, but a check names it on each load so it never depends on what an earlier load
// left behind: a check on the full lap stays on the full lap through every reload and restart.
//   node scripts/check-mobile.mjs --course slice      (or CHECK_COURSE=slice)

const args = process.argv.slice(2);
const named = args.includes('--course') ? args[args.indexOf('--course') + 1] : undefined;

/** The course under check: the full lap unless told otherwise. */
export const CHECK_COURSE = named ?? process.env.CHECK_COURSE ?? 'winters';

/** `?probe&play` -> `?probe&play&course=winters` */
export const forCourse = (query) => `${query}&course=${CHECK_COURSE}`;
