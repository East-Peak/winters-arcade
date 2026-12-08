import type { CourseId } from '../course';

/**
 * The names an event carries on its boards: who presents the race, who sponsors it and who
 * partners with it. Lettering only; the game draws each name in its own banner font and palette.
 * Pure data, keyed by course, so a different race can carry different names later.
 */
export interface Roster {
  /** Most prominent everywhere. */
  readonly presenter: string;
  /** The second tier. */
  readonly sponsors: readonly string[];
  /** The third tier, drawn smaller. */
  readonly partners: readonly string[];
}

const freezeRoster = (r: Roster): Roster =>
  Object.freeze({
    presenter: r.presenter,
    sponsors: Object.freeze([...r.sponsors]),
    partners: Object.freeze([...r.partners]),
  });

const WINTERS_ROSTER = freezeRoster({
  presenter: 'Dolce Vita Cycling',
  sponsors: ['RacelineIQ', 'One Wealth Advisors', 'AchievePTC'],
  partners: [
    'Pink Puffin Bicycles',
    'Reserve Wheels',
    'Cassette Fit Studio',
    'Clubhouse Velo',
    'Stromm Cycles',
  ],
});

/** The Cantelow cut is a piece of the Winters course, so it carries the Winters event's names. */
const ROSTERS: Readonly<Partial<Record<CourseId, Roster>>> = {
  winters: WINTERS_ROSTER,
  slice: WINTERS_ROSTER,
};

/** The roster of the event a course is raced in, or null when it has none (and shows no boards). */
export function rosterFor(id: CourseId): Roster | null {
  return ROSTERS[id] ?? null;
}

/** Every name of a roster, the presenter first, then the sponsors, then the partners. */
export function allNames(roster: Roster): readonly string[] {
  return [roster.presenter, ...roster.sponsors, ...roster.partners];
}
