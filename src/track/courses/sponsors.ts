import game from '../../../courses-src/pescadero/out/game.json';
import type { CourseId } from '../course';

/**
 * The names an event carries on its boards: who presents the race, who sponsors it and who
 * partners with it. Lettering only; the game draws each name in its own banner font and palette.
 * Pure data, keyed by course, so a different race can carry different names later.
 */
/** The colors of a club, as CSS hex. The podium's backdrop and boxes are painted from them. */
export interface ClubPalette {
  /** The ground of the backdrop. */
  readonly deep: string;
  readonly forest: string;
  readonly green: string;
  /** Tiles, numerals, the mark. */
  readonly cream: string;
  /** The two accents, used sparingly. */
  readonly pink: string;
  readonly lemon: string;
}

/** What the podium's backdrop says about the club that puts the race on. */
export interface Brand {
  /** The race, as it is lettered: "Winters Road Race". */
  readonly event: string;
  /** The line before the club's name: "Presented by". */
  readonly credit?: string;
  /** The club's mark, a name of the podium's artwork. */
  readonly mark: string;
  readonly palette: ClubPalette;
}

export interface Roster {
  /** Most prominent everywhere. */
  readonly presenter: string;
  /** The race's name, for a roster with no brand to say it; the podium's wall letters it over the presenter. */
  readonly event?: string;
  /** The second tier. */
  readonly sponsors: readonly string[];
  /** The third tier, drawn smaller. */
  readonly partners: readonly string[];
  /** The club's colors and mark for the podium's backdrop; absent, the backdrop is neutral. */
  readonly brand?: Brand;
  /** Which name has which logo file (a name of the podium's artwork); a name without one is lettered. */
  readonly logos?: Readonly<Record<string, string>>;
}

const freezeRoster = (r: Roster): Roster =>
  Object.freeze({
    presenter: r.presenter,
    ...(r.event && { event: r.event }),
    sponsors: Object.freeze([...r.sponsors]),
    partners: Object.freeze([...r.partners]),
    ...(r.brand && {
      brand: Object.freeze({ ...r.brand, palette: Object.freeze({ ...r.brand.palette }) }),
    }),
    ...(r.logos && { logos: Object.freeze({ ...r.logos }) }),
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
    'Letrigo',
    'Hummingbird Fuels',
    'Redwood Cycle House',
  ],
  // The club's own colors (from its site). The marks and logos are the club's partner slide's.
  brand: {
    event: 'Winters Road Race',
    credit: 'Presented by',
    mark: 'mark',
    palette: {
      deep: '#00210f',
      forest: '#034424',
      green: '#036a3b',
      cream: '#f5f0e6',
      pink: '#ff96d3',
      lemon: '#fbdf12',
    },
  },
  // RacelineIQ publishes no logo file: it is lettered, never drawn up.
  logos: {
    'One Wealth Advisors': 'one-wealth-advisors',
    AchievePTC: 'achieve-training-coaching',
    'Pink Puffin Bicycles': 'pink-puffin-bicycles',
    'Reserve Wheels': 'reserve',
    'Cassette Fit Studio': 'cassette-fit-studio',
    'Clubhouse Velo': 'clubhouse-velo',
    'Stromm Cycles': 'stromm-cycles',
    Letrigo: 'letrigo',
    'Hummingbird Fuels': 'hummingbird-fuels',
    'Redwood Cycle House': 'redwood-cycle-house',
  },
});

/**
 * Berkeley's race is put on by another club: it credits that club and no one else. The club's sponsors are
 * not this race's, and we hold no artwork of the club's, so there is no brand or logo to draw.
 */
const BERKELEY_ROSTER = freezeRoster({
  presenter: 'Berkeley Bicycle Club',
  event: 'Berkeley Hills Road Race',
  sponsors: [],
  partners: [],
});

/** The Cantelow cut is a piece of the Winters course, so it carries the Winters event's names. */
const ROSTERS: Readonly<Partial<Record<CourseId, Roster>>> = {
  winters: WINTERS_ROSTER,
  slice: WINTERS_ROSTER,
  berkeley: BERKELEY_ROSTER,
  pescadero: freezeRoster({
    presenter: game.about.promoter,
    event: game.about.event,
    sponsors: [],
    partners: [],
  }),
};

/** The roster of the event a course is raced in, or null when it has none (and shows no boards). */
export function rosterFor(id: CourseId): Roster | null {
  return ROSTERS[id] ?? null;
}

/**
 * Dolce Vita Cycling's own sponsors, the club that makes this game and puts on the Winters Road Race. They
 * are the club's, not any course's: a screen that lists them asks for them by this name, whatever race is chosen.
 */
export function clubSponsors(): Roster {
  return WINTERS_ROSTER;
}

/** Every name of a roster, the presenter first, then the sponsors, then the partners. */
export function allNames(roster: Roster): readonly string[] {
  return [roster.presenter, ...roster.sponsors, ...roster.partners];
}
