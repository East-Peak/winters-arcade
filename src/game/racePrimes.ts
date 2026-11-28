import type { Occurrence, OccurrenceIndex } from '../track/course';
import type { Wild } from '../track/wild';
import { GAME } from './config';
import type { Race } from './types';

/** The surprise prime's piece id; its one showing is `prime-surprise#0`. */
export const SURPRISE_PRIME_ID = 'prime-surprise';

type PrimeShowing = Occurrence<'prime'>;

/**
 * The drawn prime's place once its bell has rung (the leading rider is `GAME.prime.announce` metres
 * from the line), and null before it, and in a race that drew none. THE gate for everything the
 * player or the screen may know of it: the strip, the minimap, the road and the sound read this
 * and never `race.wild.surprise` directly.
 */
export function rungSurprise(race: Race): number | null {
  const { surprise } = race.wild;
  if (surprise === null) return null;
  let lead = -Infinity;
  for (const r of race.riders) lead = Math.max(lead, r.s);
  return lead >= surprise - GAME.prime.announce ? surprise : null;
}

const lists = new WeakMap<readonly PrimeShowing[], Map<number, readonly PrimeShowing[]>>();

/**
 * Every prime this race has, in order along the road: the course's set ones, and the surprise
 * prime when this race drew one. THE list: the rule (who wins), the bell, the events, the riders'
 * sprints and the recorder all read it. A race that drew no surprise gets the course's own array.
 * Having a prime is not knowing of it: nothing shows the drawn one until its bell has rung.
 */
export function racePrimes(marks: OccurrenceIndex, wild: Wild): readonly PrimeShowing[] {
  const { surprise } = wild;
  if (surprise === null) return marks.prime;
  let byPlace = lists.get(marks.prime);
  if (!byPlace) lists.set(marks.prime, (byPlace = new Map()));
  let list = byPlace.get(surprise);
  if (!list) {
    const drawn: PrimeShowing = {
      kind: 'prime',
      id: SURPRISE_PRIME_ID,
      at: surprise,
      occurrence: `${SURPRISE_PRIME_ID}#0`,
      lap: 0,
    };
    list = [...marks.prime, drawn].sort((a, b) => a.at - b.at);
    byPlace.set(surprise, list);
  }
  return list;
}
