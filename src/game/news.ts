import { occurrences, type CourseDefinition } from '../track/course';
import type { Race, RaceEvent } from './types';

/**
 * Pop-ups about another rider are for riders the player can see and care about. The chase
 * camera sits about 12 m back and shows the road ahead as far as a rider is still more
 * than a speck (~60 m; the far end of the road bar and the radar carry the rest); behind
 * the player only the last few metres are in frame, and 15 m is the reach of the gap chip.
 */
export const NEWS_RANGE = { ahead: 60, behind: 15 } as const;

/**
 * The KOM going to someone else is race news only if you are at the summit yourself,
 * about to cross it or just over: further back it is a name from nowhere.
 */
export const KOM_NEWS_RANGE = 150;

/** Is `rider` (not the player) close enough to the player to be on screen and relevant? */
export function isNewsFromRider(race: Race, rider: number): boolean {
  const player = race.riders[0];
  const other = race.riders[rider];
  if (!player || !other || rider === 0) return false;
  const gap = other.s - player.s;
  return gap <= NEWS_RANGE.ahead && gap >= -NEWS_RANGE.behind;
}

/** A KOM event for someone else, worth a pop-up for a player this close to the summit. */
export function isNewsKom(race: Race, event: RaceEvent, course: CourseDefinition): boolean {
  const player = race.riders[0];
  if (event.type !== 'kom' || event.rider === 0 || !player) return false;
  const top = occurrences(course, 'kom').find((o) => o.occurrence === event.occurrence);
  return top !== undefined && Math.abs(top.at - player.s) <= KOM_NEWS_RANGE;
}

/** The sweep where the yellow line tempts: metres past the summit. */
export const SWEEP = { from: 150, to: 520 } as const;
/** Between two looks the player may not have jumped further than this, or the section was not ridden. */
const MAX_LOOK_GAP = 40;

export interface SweepJudge {
  /**
   * Call every step with the player's `s`. Null until the sweep ends; then, once, whether
   * the player rode the whole of it on the tarmac, on the legal side of the line.
   */
  step(s: number, state: { overLine: boolean; offRoad: boolean }): boolean | null;
  /** A close call or bust at `s`: it spoils the praise only if it happened in the sweep itself. */
  spoil(s: number): void;
}

/** "Clean line" praises a section: it must have been ridden, all of it, to be praised. */
export function createSweepJudge(komAt: number): SweepJudge {
  const from = komAt + SWEEP.from;
  const to = komAt + SWEEP.to;
  let clean = true;
  let previous: number | null = null;
  let judged = false;
  return {
    step(s, { overLine, offRoad }) {
      if (judged) return null;
      const inside = s >= from && s < to;
      if (inside && (overLine || offRoad)) clean = false;
      // The first look must be at the start of the section, or before it; after that, no
      // leaping across any part of it.
      if (
        previous === null
          ? s > from + MAX_LOOK_GAP
          : s >= from && previous < to && s - previous > MAX_LOOK_GAP
      )
        clean = false;
      previous = s;
      if (s < to) return null;
      judged = true;
      return clean;
    },
    spoil(s) {
      if (s >= from && s < to) clean = false;
    },
  };
}
