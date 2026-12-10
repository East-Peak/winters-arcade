/**
 * The whole callout policy, one row per pop-up key: how big it is, how much it matters, and
 * how long it may wait for its turn before it is no longer news. The director reads this and
 * nothing else; to change what the player sees and when, change a row.
 *
 * - `size`: BIG for what the player did or what happened to them; a small toast for other
 *   riders and for cues that are about nobody (a pop-up about another rider is always a toast,
 *   whatever its row says).
 * - `priority`: higher goes first when several wait for the same slot, and a paced message
 *   that outranks the last one shown does not wait out the spacing.
 * - `expiryMs`: a message still waiting this long after it arrived is dropped, never shown stale.
 * - `paced`: counts toward the spacing between BIGs. Warnings and answers to the player's own
 *   button are not paced: they never wait on it and never start it, so a boost banner cannot
 *   starve a bottle, and a bottle cannot hold back a yellow-line warning.
 * - `answer`: the answer to the player's own button (boost, no boosts): it replaces a showing
 *   paced BIG that ranks below it, at once, so a press is not lost behind "Sitting in".
 */
export interface CalloutRow {
  readonly size: 'big' | 'toast';
  readonly priority: number;
  readonly expiryMs: number;
  readonly paced: boolean;
  /** The answer to the player's own button: it replaces a paced BIG of lower priority. */
  readonly answer?: true;
  /** BIG even when it names another rider: race results the rules owe the player (a prime's winner). */
  readonly bigForAnyRider?: true;
}

/** Longest a banner or toast stays up, ms: under the 1.2 s the design allows. */
export const BANNER_MS = 1100;

/** Waiting for a slot up to this long is fine for a warning: the banner ahead of it is under 1.2 s. */
const WARNING_EXPIRY = 2500;

export const POLICY = {
  cooperation: { size: 'toast', priority: 31, expiryMs: 2000, paced: false },
  // Warnings: what is about to cost the player, or already has.
  lastKilometre: { size: 'big', priority: 95, expiryMs: 4000, paced: false },
  closeCall: { size: 'big', priority: 90, expiryMs: WARNING_EXPIRY, paced: false },
  yellowLine: { size: 'big', priority: 85, expiryMs: WARNING_EXPIRY, paced: false },
  crash: { size: 'big', priority: 80, expiryMs: WARNING_EXPIRY, paced: false },
  offRoad: { size: 'big', priority: 75, expiryMs: WARNING_EXPIRY, paced: false },
  released: { size: 'big', priority: 70, expiryMs: 3000, paced: false },
  // The player's own button: it takes the place of a paced BIG that matters less (chatter,
  // a reward); behind a warning or a bigger BIG it waits out one banner, no longer.
  attack: { size: 'big', priority: 30, expiryMs: BANNER_MS + 100, paced: false, answer: true },
  noBoosts: { size: 'big', priority: 40, expiryMs: BANNER_MS + 100, paced: false, answer: true },
  // Rewards and news about the player: rare, spaced.
  kom: { size: 'big', priority: 60, expiryMs: 3000, paced: true },
  // A prime's winner is named to the player as a BIG, whoever it is and wherever they are.
  prime: { size: 'big', priority: 58, expiryMs: 3000, paced: true, bigForAnyRider: true },
  grab: { size: 'big', priority: 55, expiryMs: 3000, paced: true },
  pickup: { size: 'big', priority: 50, expiryMs: 2500, paced: true },
  missedBottle: { size: 'big', priority: 45, expiryMs: 2000, paced: true },
  cleanLine: { size: 'big', priority: 25, expiryMs: 1500, paced: true },
  sittingIn: { size: 'big', priority: 20, expiryMs: 1200, paced: true },
  // The road turns into a strong crosswind: a cue, ranked just above "Sitting in" and below the
  // player's own button, so a boost press is never lost behind it (the press replaces it).
  crosswind: { size: 'big', priority: 26, expiryMs: 3000, paced: true },
  // Cues about nobody, and other riders' news.
  feedAhead: { size: 'toast', priority: 50, expiryMs: 2500, paced: false },
  windUp: { size: 'toast', priority: 30, expiryMs: 1500, paced: false },
  // Why the cups ahead of a player clear of the field turned to ghosts: a toast, never over a warning. It is
  // said once a race, so it may wait out a run of banners (on a short phone a toast waits for
  // every BIG): it is still true, and dropped it would never be said.
  cupLeft: { size: 'toast', priority: 32, expiryMs: 5000, paced: false },
  // The player's ally holds the front for the player's move: news about another rider, a toast.
  allyBlock: { size: 'toast', priority: 35, expiryMs: 3000, paced: false },
} as const satisfies Record<string, CalloutRow>;

export type PopupKey = keyof typeof POLICY;

/** Fewest ms between two paced BIGs. */
export const PACING_MS = 10_000;
/**
 * Toasts up at once. One: on a phone the band under the road bar and above the road centre
 * holds a BIG, or a BIG and one toast, or one toast, and nothing more.
 */
export const MAX_TOASTS = 1;
