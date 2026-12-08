import type { Facts } from './source';

type Climb = Facts['climbs'][number];

/** A finish this close (real metres) to a summit stands on it. */
const SUMMIT_REACH_M = 100;

/**
 * The climb that carries the KOM: the main one, unless the finish stands on its summit, where a
 * KOM would collide with the line. Then it goes to the previous climb by summit, with a note.
 */
export function chooseKomClimb(
  climbs: readonly Climb[],
  finishM: number,
): { climb: Climb; note?: string } {
  const main = climbs.find((c) => c.main) as Climb;
  if (Math.abs(finishM - main.summitM) > SUMMIT_REACH_M) return { climb: main };
  const earlier = climbs
    .filter((c) => c.summitM < main.summitM)
    .sort((a, b) => b.summitM - a.summitM)[0];
  if (!earlier) return { climb: main };
  return {
    climb: earlier,
    note: `The KOM is on ${earlier.name}, the previous climb, because the finish stands on the summit of ${main.name}.`,
  };
}
