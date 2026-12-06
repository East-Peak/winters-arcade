import type { SnapshotSource } from '../feedback/snapshot';
import { raceSituation } from '../game/situation';
import type { Race } from '../game/types';
import type { Track } from '../track/types';

/**
 * What a feedback report says about the race: the player's place, distance and busts, and the
 * groups and gaps exactly as the HUD's tracker has them (`raceSituation`: gaps in seconds, group
 * sizes, the ref's gap). Read from the race, never written to it.
 */
export function raceFacts(
  race: Race,
  track: Track,
  course: string,
  seed: number,
  dt: number,
): SnapshotSource['race'] | undefined {
  const me = race.riders.find((r) => r.isPlayer);
  if (!me) return undefined;
  const situation = raceSituation(race, track);
  const mine = situation.groups.findIndex((g) => g.hasPlayer);
  const facts: NonNullable<SnapshotSource['race']> = {
    course,
    seed,
    tick: Math.round(race.time / dt),
    distanceM: me.s,
    position: race.riders.filter((r) => r.s > me.s).length + 1,
    fieldSize: race.riders.length,
    busts: me.penalty.busts,
    refGapS: situation.moto.gap,
    refWatching: situation.moto.watching,
  };
  const group = situation.groups[mine];
  if (group) {
    facts.groupSize = group.size;
    facts.groupsAhead = mine;
    facts.groupsBehind = situation.groups.length - 1 - mine;
  }
  if (situation.ahead) {
    facts.gapAheadS = situation.ahead.seconds;
    facts.aheadSize = situation.ahead.size;
  }
  if (situation.behind) {
    facts.gapBehindS = situation.behind.seconds;
    facts.behindSize = situation.behind.size;
  }
  return facts;
}
