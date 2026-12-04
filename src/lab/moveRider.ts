import { canPush, contextAction, isHeld } from '../sim';
import { END_GAP, FORM_GAP } from '../game/move';
import { paceOf } from '../game/raceRead';
import type { Control, Race, Rider } from '../game/types';

/**
 * The lab's lone move (B4 step 0): the lab rider makes a move at a named place, so a study can ask
 * whether the field lets it go. Nothing here changes a rule. Everything is pinned:
 *  - it is made at `at`, the first step the leader of the field is that far along;
 *  - the rider is put `ahead` metres in front of the leader, at the leader's speed, keeping its
 *    lane and Legs, and holds exactly `matches` boosts;
 *  - it lights every boost it holds at once and pushes for as long as it can (until Legs reach the
 *    push floor, once, for good); after that it rides as the persona it is.
 */
export interface MoveSpec {
  readonly at: number;
  readonly matches: number;
  readonly ahead: number;
  /**
   * An attack from wherever the rider is, as a player can make it: it is not put anywhere, it only holds
   * `matches` boosts when it makes the move. (By default it is put `ahead` metres in front of the leader,
   * which no player can do, and which is what the survival studies use.)
   */
  readonly inPlace?: boolean;
  /** With `inPlace`: do not touch the rider's boosts at all (no top-up, none taken away): it attacks with the ones it has. */
  readonly keepBoosts?: boolean;
  /**
   * When the attack begins: by default the first step the field's leader reaches `at`; `secondWheel`, the first step
   * at or past `at` on which the lab rider is second on the road (one rider ahead of it); `midBunch`, the first such
   * step on which two or three riders are ahead of it (third or fourth of six).
   */
  readonly when?: 'secondWheel' | 'midBunch';
}

/**
 * Three boosts lit at once and stacked, six metres up the road: the hardest honest attack a
 * rider can make. (Measured first: one boost plus push opens no more than 0.3 s on the flats, the
 * field simply rides it down, so a one-boost move is no test of survival.)
 */
export const LONE_MOVE = { matches: 3, ahead: 6 } as const;

/**
 * The three places the study makes it (race distance on `winters`): the opening flats, where the
 * catch-up help is full; the middle of the taper (the help fades from the feed's end, 2,600 m, to
 * the KOM, 3,400 m, so 2,300 m is ahead of the feed); and just past the KOM, where it is zero.
 */
export const MEASURE_PLACES = { flats: 800, taper: 2300, pastKom: 3500 } as const;

// The game's own thresholds: a move exists once its gap passes FORM_GAP, and ends when it falls under END_GAP.
export { END_GAP, FORM_GAP };
/** A move that has not formed this many seconds after it was made never did. */
export const FORM_WINDOW = 30;

/** Is it time for the lab rider to make its move (see `MoveSpec.when`)? */
export function moveReady(race: Race, spec: MoveSpec): boolean {
  const mine = (race.riders[0] as Rider).s;
  if (spec.when !== undefined) {
    const ahead = race.riders.filter((r) => r.s > mine).length;
    return (
      mine >= spec.at && (spec.when === 'secondWheel' ? ahead === 1 : ahead === 2 || ahead === 3)
    );
  }
  return Math.max(...race.riders.slice(1).map((r) => r.s)) >= spec.at;
}

/** The race with the lab rider put where the move is made; nobody else is touched. */
export function placeMover(race: Race, spec: MoveSpec): Race {
  if (spec.inPlace === true && spec.keepBoosts === true) return race;
  if (spec.inPlace === true) {
    return {
      ...race,
      riders: race.riders.map((r, i) =>
        i === 0 ? { ...r, effort: { ...r.effort, matches: spec.matches } } : r,
      ),
    };
  }
  const front = race.riders.slice(1).reduce((best, r) => (r.s > best.s ? r : best));
  return {
    ...race,
    riders: race.riders.map((r, i) =>
      i === 0
        ? {
            ...r,
            s: front.s + spec.ahead,
            v: front.v,
            effort: { ...r.effort, matches: spec.matches },
          }
        : r,
    ),
  };
}

/**
 * Seconds from the best-placed other rider up to the lab rider, at that rider's speed (the same
 * convention as `raceRead`'s gaps): how long the field needs to ride to where the move is now.
 */
export function fieldGap(race: Race): number {
  const others = race.riders.slice(1).filter((r) => r.finishTime === null);
  if (others.length === 0) return Infinity;
  const front = others.reduce((best, r) => (r.s > best.s ? r : best));
  return ((race.riders[0] as Rider).s - front.s) / paceOf(front);
}

export type MoveOutcome = 'pending' | 'formed' | 'caught' | 'noMove' | 'away' | 'raceEnded';

export interface MoveTracker {
  /** `since`: seconds since the move was made; `gap`: its gap to the field now. */
  update(since: number, gap: number): void;
  /** Where the move stands: `pending`, `formed`, `caught` or `noMove`. */
  outcome(): MoveOutcome;
  /** The outcome once the lab rider crosses the line (or the race is over). */
  finish(): MoveOutcome;
}

/** Follows one move's gap through the forming and ending thresholds (with hysteresis). */
export function createMoveTracker(): MoveTracker {
  let state: 'pending' | 'formed' | 'caught' | 'noMove' = 'pending';
  return {
    update(since, gap) {
      if (state === 'pending') {
        if (gap > FORM_GAP) state = 'formed';
        else if (since > FORM_WINDOW) state = 'noMove';
      } else if (state === 'formed' && gap < END_GAP) state = 'caught';
    },
    outcome: () => state,
    finish: () => (state === 'formed' ? 'away' : state === 'pending' ? 'raceEnded' : state),
  };
}

/** The move's memory, kept by the caller: the boost has been pressed; push has run out for good. */
export interface MovePhase {
  fired: boolean;
  spent: boolean;
}

/**
 * The lab rider's control while it makes its move: `base` (the persona's own) with the boost
 * pressed until the stack is full, and push held while it can.
 */
export function moveControl(base: Control, me: Rider, phase: MovePhase): Control {
  if (phase.spent) return base;
  let control = base;
  // Every boost it holds is lit at once (stacked, up to the stack limit), on the first steps of the move.
  if (contextAction({ effort: me.effort, held: isHeld(me.penalty) }) === 'attack') {
    phase.fired = true;
    control = { ...control, action: true };
  }
  if (phase.fired && !canPush(me.effort)) phase.spent = true;
  return phase.spent ? control : { ...control, push: true };
}
