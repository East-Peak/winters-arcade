import type { Race } from '../game/types';
import type { SnapshotSource } from '../feedback/snapshot';

/**
 * What a feedback report says about the race: the player's place, distance and busts, and the gaps
 * to the riders either side. A gap is the distance between the two over the player's own speed (the
 * game keeps no time gap), so it is rough, and left out when the player is not moving.
 * Read from the race, never written to it.
 */
export function raceFacts(
  race: Race,
  course: string,
  seed: number,
  dt: number,
): SnapshotSource['race'] | undefined {
  const me = race.riders.find((r) => r.isPlayer);
  if (!me) return undefined;
  const others = race.riders.filter((r) => r !== me);
  const ahead = others.filter((r) => r.s > me.s);
  const behind = others.filter((r) => r.s <= me.s);
  const facts: NonNullable<SnapshotSource['race']> = {
    course,
    seed,
    tick: Math.round(race.time / dt),
    distanceM: me.s,
    position: ahead.length + 1,
    fieldSize: race.riders.length,
    busts: me.penalty.busts,
  };
  if (me.v >= 1) {
    const next = Math.min(...ahead.map((r) => r.s));
    const last = Math.max(...behind.map((r) => r.s));
    if (ahead.length > 0) facts.gapAheadS = (next - me.s) / me.v;
    if (behind.length > 0) facts.gapBehindS = (me.s - last) / me.v;
  }
  return facts;
}
