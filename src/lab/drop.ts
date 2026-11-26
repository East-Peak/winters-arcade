import { GAME } from '../game/config';
import { raceSituation } from '../game/situation';
import type { Race, Rider } from '../game/types';
import { Track } from '../track/types';
import { quantile } from './metrics';

/** "Back with the group" means finishing within this many seconds of its median. */
export const BACK_WITH_GROUP = 1.5;

export interface DropReference {
  /** `own`: the group the player was riding in. `ahead`/`behind`: they were alone, so the nearest group. */
  readonly kind: 'own' | 'ahead' | 'behind';
  /** Roster indices of the riders the gap is measured against (never the player). */
  readonly riders: number[];
}

export interface Dropped {
  readonly race: Race;
  /** Riders in the player's own group when the drop triggered (player included). */
  readonly groupSize: number;
  readonly gapSeconds: number;
  readonly reference: DropReference;
}

/**
 * Sets the player back so they are `seconds` behind the tail of the group they were
 * riding in. The tail is the rearmost rider of that group (the player included — a player
 * already at the back of their group drops `seconds` further). "Seconds" is metres over the
 * tail's own speed. The player keeps their lane, Legs and boosts and is given the tail's
 * speed; if that spot is on top of someone they slide back 2.5 m at a time.
 *
 * It also records who the gap is measured against: the other riders of that group, or, for
 * a player who was alone, those of the nearest group ahead (behind, if they led alone).
 */
export function dropPlayer(race: Race, track: Track, seconds: number): Dropped {
  const player = race.riders[0] as Rider;
  const { groups } = raceSituation(race, track);
  const index = Math.max(
    0,
    groups.findIndex((g) => g.hasPlayer),
  );
  const own = groups[index];
  const members = (own?.riders ?? []).map((m) => race.riders[m.kit] as Rider);
  const tail = members.reduce((back, r) => (r.s < back.s ? r : back), player);
  const speed = Math.max(tail.v, 1);
  let s = tail.s - seconds * speed;
  const blocked = (): boolean =>
    race.riders.some(
      (r) =>
        r !== player &&
        Math.abs(r.s - s) < GAME.bump.length * 1.3 &&
        Math.abs(r.d - player.d) < GAME.bump.width * 2,
    );
  while (blocked() && s > 0) s -= 2.5;
  const riders = race.riders.map((r, i) => (i === 0 ? { ...r, s, v: speed } : r));

  const others = (own?.riders ?? []).filter((m) => !m.isPlayer).map((m) => m.kit);
  let reference: DropReference = { kind: 'own', riders: others };
  if (others.length === 0) {
    const ahead = groups[index - 1];
    const behind = groups[index + 1];
    const pick = ahead ?? behind;
    reference = {
      kind: ahead ? 'ahead' : 'behind',
      riders: (pick?.riders ?? []).map((m) => m.kit),
    };
  }
  return {
    race: { ...race, riders },
    groupSize: members.length,
    gapSeconds: (tail.s - s) / speed,
    reference,
  };
}

/**
 * Seconds the player finished behind the median finishing time of the group they were
 * dropped from (floored at 0); null for a player who was disqualified.
 */
export function droppedGroupGap(
  playerTotal: number | null,
  memberTotals: readonly number[],
): number | null {
  if (playerTotal === null || memberTotals.length === 0) return null;
  return Math.max(0, playerTotal - quantile(memberTotals, 0.5));
}
