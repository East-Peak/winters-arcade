import type { Allocation } from '../game/allocation';
import type { RiderProfile } from '../game/roster';

/**
 * What the bunch did, counted from the jobs the race handed out each second: how many times a
 * rider went to work (an entry: a job other than riding, after riding), rider-seconds at work, the
 * most entries one rider made in any rolling minute (the flicker count), and how long after the
 * first tick seen the first job was given.
 */
export interface TacticsCount {
  readonly entries: number;
  /** The entries by kind of job. */
  readonly chases: number;
  readonly bridges: number;
  readonly blocks: number;
  /** Rider-seconds spent in a working job. */
  readonly seconds: number;
  /** Entries by roster index. */
  readonly byRider: readonly number[];
  /** The most entries one rider made in a rolling minute (entries in the 60 s ending at each entry). */
  readonly maxPerMinute: number;
  /** Ticks from the first tick seen to the first working job, or null if there never was one. */
  readonly firstAfter: number | null;
}

export interface TacticsCounter {
  update(allocation: Allocation): void;
  result(): TacticsCount;
}

export function createTacticsCounter(): TacticsCounter {
  let lastTick = -Infinity;
  let firstTick: number | null = null;
  let firstAfter: number | null = null;
  let seconds = 0;
  let previous: readonly string[] | null = null;
  const byRider: number[] = [];
  const kinds = { chase: 0, bridge: 0, block: 0 };
  const at: number[][] = [];
  return {
    update(allocation) {
      if (allocation.tick <= lastTick) return;
      lastTick = allocation.tick;
      firstTick ??= allocation.tick;
      allocation.roles.forEach((role, i) => {
        byRider[i] ??= 0;
        at[i] ??= [];
        if (role === 'ride') return;
        seconds++;
        if (firstAfter === null) firstAfter = allocation.tick - (firstTick as number);
        // A job already under way when counting began is not an entry; a change from one working job straight to another is.
        if (previous !== null && (previous[i] ?? 'ride') !== role) {
          byRider[i] = (byRider[i] as number) + 1;
          kinds[role]++;
          (at[i] as number[]).push(allocation.tick);
        }
      });
      previous = allocation.roles;
    },
    result() {
      let maxPerMinute = 0;
      for (const ticks of at) {
        ticks.forEach((t, k) => {
          const inside = ticks.slice(0, k + 1).filter((u) => u > t - 60).length;
          maxPerMinute = Math.max(maxPerMinute, inside);
        });
      }
      return {
        entries: byRider.reduce((a, b) => a + b, 0),
        chases: kinds.chase,
        bridges: kinds.bridge,
        blocks: kinds.block,
        seconds,
        byRider: [...byRider],
        maxPerMinute,
        firstAfter,
      };
    },
  };
}

/** The lab's willingness arms: the hand-set numbers, nobody willing, or everybody willing. */
export type Willingness = 'set' | 'zero' | 'all';

/** The roster with every computer rider's willingness set for the arm (nothing else changes). */
export function withWillingness(
  roster: readonly RiderProfile[],
  mode: Willingness,
): RiderProfile[] {
  if (mode === 'set') return [...roster];
  return roster.map((r) =>
    r.tactics ? { ...r, tactics: { ...r.tactics, willing: mode === 'zero' ? 0 : 1 } } : r,
  );
}
