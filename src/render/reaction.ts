/*
 * The small moments of life along the road, as pure functions the scene and the shader share: who
 * reacts to the rider and when, how cloth sways, where the dog is. The GPU side (motionMaterial.ts)
 * writes the same window into its vertex shader from these constants.
 */

/** A window in metres ahead of the player (positive is ahead along the road). */
export interface ReactionWindow {
  /** The person starts to react when the rider is this far behind them. */
  readonly from: number;
  /** Fully reacting from here. */
  readonly full: number;
  /** Stays fully reacting until the rider is this far past (a negative `ahead`). */
  readonly hold: number;
  /** Done once the rider is this far past. */
  readonly until: number;
  /** Ignores people farther than this to the side. */
  readonly lateral: number;
}

/** A spectator: cheers from 25 m ahead of the rider, settles over the 20 m after he has passed. */
export const CHEER: ReactionWindow = { from: 25, full: 14, hold: -2, until: -22, lateral: 40 };
/** A feed handler: the arm goes out as the rider enters the lane, and comes back as he leaves it. */
export const REACH: ReactionWindow = { from: 12, full: 5, hold: -1, until: -9, lateral: 20 };

const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
const smooth = (x: number): number => {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
};

/** How much of the reaction a person shows, 0 to 1: `ahead` metres along the road, `lateral` metres off its line. */
export function reactionWeight(ahead: number, lateral: number, w: ReactionWindow): number {
  const up = smooth((w.from - ahead) / (w.from - w.full));
  const down = smooth((ahead - w.until) / (w.hold - w.until));
  const side = 1 - smooth((Math.abs(lateral) - w.lateral * 0.8) / (w.lateral * 0.2));
  return Math.min(up, down) * side;
}

/** The sway of a hanging cloth at time `t` (s): a slow wave, `phase` apart from its neighbors. */
export function swayOffset(t: number, phase: number, amplitude: number): number {
  return Math.sin(t * 1.7 + phase) * amplitude;
}

/** The dog trots at this many times the rider's progress along the run, so he runs ahead beside him. */
export const DOG_SPEED = 1.25;
/** The dog starts to run when the rider is this far behind the start of its run, metres. */
export const DOG_WAKES = 30;

export interface DogState {
  readonly s: number;
  readonly mode: 'run' | 'sit';
}

/** Where the dog is along its run (lap metres) and whether it is trotting or sitting, from the player's lap distance. */
export function dogAt(playerS: number, run: { from: number; to: number }): DogState {
  const covered = (playerS - (run.from - DOG_WAKES)) * DOG_SPEED;
  if (covered <= 0) return { s: run.from, mode: 'sit' };
  const s = run.from + covered;
  return s >= run.to ? { s: run.to, mode: 'sit' } : { s, mode: 'run' };
}

/** The motion kind of a vertex that does not move (see motionMaterial.ts). */
export const MOTION_NONE = 9;
/** The motion kinds of a person reacting: a spectator's cheer and a feed handler's reach. */
export const MOTION_CHEER = 0;
export const MOTION_REACH = 1;
/** A clapper: the arms part and meet on the clock, as much as the cheer's weight lets them. */
export const MOTION_CLAP = 4;
/** A planted marshal waves the flag on a slower clock, without bouncing. */
export const MOTION_WAVE = 5;
export const WAVE_RATE = 3;
/** How fast a clapper claps: the clock's rate (radians a second) of the part-and-meet. */
export const CLAP_RATE = 11;

/** Whether a motion kind turns a part about a pivot (the reactions) rather than displacing it. */
export const TURNS = (kind: number): boolean =>
  kind === MOTION_CHEER || kind === MOTION_REACH || kind === MOTION_CLAP || kind === MOTION_WAVE;

/** The radio mast's red beacon: lit for the first 0.7 s of every 2 s, at time `t` (s). */
export function beaconLit(t: number): boolean {
  return ((t % 2) + 2) % 2 < 0.7;
}
