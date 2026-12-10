import type { Race } from './types';

/**
 * What the race panel says about the move (B4 step 6): one line, from the race alone. Pure; the words
 * are the UI's (`ui/copy.ts`). Nothing about any computer rider's effort is read here or shown.
 *
 * - `blocking`: an ally of the move holds the front of the field;
 * - `chase`: riders are working to bring it back (`working` of them, chasing or bridging);
 * - `hesitating`: nobody is.
 */
export type TacticsKind = 'blocking' | 'chase' | 'hesitating';

export interface TacticsLine {
  readonly kind: TacticsKind;
  /** How many riders are chasing or bridging. */
  readonly working: number;
}

/** A course with tactics is one whose computer riders have tactics (the slice's do not). */
const hasTactics = (race: Race): boolean =>
  race.riders.some((r) => r.profile.tactics !== undefined);

/** A blocker that has the front of the field (it has finished coming through). */
const holdsFront = (race: Race, i: number): boolean => {
  const r = race.riders[i];
  return (
    race.allocation.roles[i] === 'block' && r?.brain.intent === 'block' && r.brain.memory.hold === 1
  );
};

export function tacticsLine(race: Race): TacticsLine | null {
  const live = race.move.move;
  if (race.cooperation && live) {
    const state = race.cooperation;
    const field = state.groups
      .filter((g) => g.riders.every((i) => !live.riders.includes(race.riders[i]!.profile.id)))
      .sort((a, b) => b.riders.length - a.riders.length)[0];
    const working =
      field?.riders.filter((i) => race.time - (state.lastPull[i] ?? -Infinity) <= 12).length ?? 0;
    return { kind: working ? 'chase' : 'hesitating', working };
  }
  if (live === null || !hasTactics(race)) return null;
  const working = race.allocation.roles.filter((r) => r === 'chase' || r === 'bridge').length;
  if (race.riders.some((_, i) => holdsFront(race, i))) return { kind: 'blocking', working };
  return { kind: working > 0 ? 'chase' : 'hesitating', working };
}

/**
 * The player's ally, by roster index, when it holds the front of the field for the player's own move;
 * otherwise null. The popup "is blocking for you" says it once.
 */
export function allyBlocksFor(race: Race): number | null {
  const me = race.riders[0];
  if (!me || race.move.move === null || !hasTactics(race)) return null;
  if (!race.allocation.members[0] || me.profile.ally === undefined) return null;
  const i = race.riders.findIndex(
    (r, j) => j !== 0 && r.profile.ally === me.profile.ally && holdsFront(race, j),
  );
  return i < 0 ? null : i;
}
