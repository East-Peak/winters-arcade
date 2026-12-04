import type { Rider } from '../game/types';
import { createMoveWatch, type MoveLife, type WatchSummary } from './moveWatch';
import { MEASURE_PLACES } from './moveRider';
import type { NamedWind } from './moveStudy';
import { playRace } from './play';
import type { PersonaId } from './personas';

/**
 * Legal attacks in real play (B4 review, ruling 27). Measurement only: nothing here changes a rule, and nothing
 * here does what a player cannot do. An attack is made in place (the rider is not put anywhere, its speed is
 * not replaced) with the boosts it already holds (none added, none taken away); it lights them all and
 * pushes while it can (`moveControl`). The ordinary race has no lab attacker at all.
 */
export type AttackFrom = 'midBunch' | 'secondWheel';
export type AttackPlace = keyof typeof MEASURE_PLACES;

export interface AttackRow {
  readonly seed: number;
  readonly place: AttackPlace;
  readonly from: AttackFrom;
  readonly wind: string;
  /** False when the rider never stood where the attack was to begin (it never began). */
  readonly attacked: boolean;
  readonly matchesHeld: number;
  /** Place on the road (1 is first) when it began. */
  readonly rankAtAttack: number;
  /** The player was already in a live move when it began (it is not counted as formed by the attack). */
  readonly alreadyIn: boolean;
  /** A move holding the player formed at or after the attack; seconds after it began, or null. */
  readonly formed: boolean;
  readonly formedAfter: number | null;
  /** How that move ended; null if none formed. */
  readonly end: MoveLife['end'] | null;
  readonly secondsInMove: number;
  readonly lineSeconds: WatchSummary['lineSeconds'];
}

export function attackRow(
  seed: number,
  place: AttackPlace,
  from: AttackFrom,
  wind: NamedWind,
): AttackRow {
  const watch = createMoveWatch();
  let attackedAt: number | null = null;
  let matchesHeld = 0;
  let rankAtAttack = 0;
  let alreadyIn = false;
  const record = playRace({
    seed,
    persona: 'competent',
    course: 'winters',
    wind: wind.wind,
    move: {
      at: MEASURE_PLACES[place],
      matches: 0,
      ahead: 0,
      inPlace: true,
      keepBoosts: true,
      when: from,
    },
    onMove: (race) => {
      const me = race.riders[0] as Rider;
      attackedAt = race.time;
      matchesHeld = me.effort.matches;
      rankAtAttack = 1 + race.riders.filter((r) => r.s > me.s).length;
      alreadyIn = race.move.move?.riders.includes(me.profile.id) ?? false;
    },
    onStep: (_before, after) => watch.observe(after),
  });
  void record;
  const summary = watch.finish();
  const mine =
    attackedAt === null
      ? undefined
      : summary.moves.find((m) => m.withPlayer && m.formedAt >= attackedAt!);
  return {
    seed,
    place,
    from,
    wind: wind.name,
    attacked: attackedAt !== null,
    matchesHeld,
    rankAtAttack,
    alreadyIn,
    formed: mine !== undefined,
    formedAfter: mine && attackedAt !== null ? mine.formedAt - attackedAt : null,
    end: mine?.end ?? null,
    secondsInMove: summary.secondsInMove,
    lineSeconds: summary.lineSeconds,
  };
}

export interface OrdinaryRow {
  readonly seed: number;
  readonly persona: PersonaId;
  readonly wind: string;
  readonly raceSeconds: number;
  readonly moves: readonly MoveLife[];
  readonly secondsInMove: number;
  readonly lineSeconds: WatchSummary['lineSeconds'];
}

/** An ordinary race: the persona at the controls, the field as shipped, no lab attacker. */
export function ordinaryRow(seed: number, persona: PersonaId, wind: NamedWind): OrdinaryRow {
  const watch = createMoveWatch();
  let raceSeconds = 0;
  playRace({
    seed,
    persona,
    course: 'winters',
    wind: wind.wind,
    onStep: (_before, after) => {
      watch.observe(after);
      raceSeconds = after.time;
    },
  });
  const summary = watch.finish();
  return {
    seed,
    persona,
    wind: wind.name,
    raceSeconds,
    moves: summary.moves,
    secondsInMove: summary.secondsInMove,
    lineSeconds: summary.lineSeconds,
  };
}
