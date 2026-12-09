/**
 * Which screen the game is on, as data. The controller asks `nextScreen` and does the work
 * that goes with each arrival; an event that means nothing in the current state is ignored,
 * so a double tap or a stray key can never skip a screen.
 */

export const SCREEN_STATES = [
  'title',
  'racing',
  'paused',
  /** The player's race is over; the results are on their way. */
  'finishing',
  /** The ref has the last word; the results wait a little longer. */
  'disqualified',
  'podium',
  'results',
] as const;
export type ScreenState = (typeof SCREEN_STATES)[number];

export const SCREEN_EVENTS = [
  /** Start or replay a race. */
  'start',
  'pause',
  'resume',
  /** From the pause menu. */
  'restart',
  /** From the pause menu: back to the title. */
  'quit',
  'changeRace',
  'finished',
  'disqualified',
  'delayElapsed',
  'podiumDone',
] as const;
export type ScreenEvent = (typeof SCREEN_EVENTS)[number];

export const TRANSITIONS: Readonly<
  Record<ScreenState, Readonly<Partial<Record<ScreenEvent, ScreenState>>>>
> = {
  title: { start: 'racing' },
  racing: { pause: 'paused', finished: 'finishing', disqualified: 'disqualified' },
  paused: { resume: 'racing', restart: 'racing', quit: 'title', changeRace: 'title' },
  finishing: { delayElapsed: 'podium' },
  disqualified: { delayElapsed: 'podium' },
  podium: { podiumDone: 'results' },
  results: { start: 'racing', changeRace: 'title' },
};

/** Does `event` mean anything on this screen? */
export function isLegal(state: ScreenState, event: ScreenEvent): boolean {
  return TRANSITIONS[state][event] !== undefined;
}

export function nextScreen(state: ScreenState, event: ScreenEvent): ScreenState {
  return TRANSITIONS[state][event] ?? state;
}

/** Is a race on screen (running, or held under the pause menu)? */
export function isRaceScreen(state: ScreenState): boolean {
  return state === 'racing' || state === 'paused';
}

/** The three-word mode the HUD's button and the checks' probe have always used: its real contract. */
export function raceMode(state: ScreenState): 'title' | 'racing' | 'over' {
  if (state === 'title') return 'title';
  return isRaceScreen(state) ? 'racing' : 'over';
}
