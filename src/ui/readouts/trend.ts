/**
 * What a gap did, not what the speeds say. The ladder compares each rider's gap to you now with
 * the same gap a few seconds ago on the race clock, and calls it closing or opening only when it
 * moved by more than a wobble. Display only: nothing in the race reads it.
 */

/** The gap now is compared with the gap this many race seconds ago. */
export const TREND_WINDOW_S = 3;
/** A gap that moved less than this over the window is steady. */
export const TREND_MIN_CHANGE_S = 0.3;
/** Samples closer together than this are skipped, which bounds the history. */
const SAMPLE_EVERY_S = 0.05;

export type GapTrend = 'closing' | 'opening' | 'steady';

interface Sample {
  readonly t: number;
  readonly gap: number;
}

export interface GapHistory {
  /** One frame's gap (seconds, + up the road) for a rider at race time `time`. */
  record(kit: number, time: number, gap: number): void;
  trend(kit: number): GapTrend;
  /** Samples held for a rider (for the bound on memory). */
  size(kit: number): number;
  clear(): void;
}

export function createGapHistory(): GapHistory {
  const series = new Map<number, Sample[]>();
  return {
    record(kit, time, gap) {
      if (!Number.isFinite(gap) || !Number.isFinite(time)) return void series.delete(kit);
      let s = series.get(kit);
      const last = s?.[s.length - 1];
      // A clock that goes backwards is a new race.
      if (!s || (last && time < last.t)) series.set(kit, (s = []));
      if (last && time < last.t + SAMPLE_EVERY_S && s.length > 0 && time >= last.t) return;
      s.push({ t: time, gap });
      // Keep one sample at or before the window's start, drop what is older than that.
      const cutoff = time - TREND_WINDOW_S;
      while (s.length > 1 && (s[1] as Sample).t <= cutoff) s.shift();
    },
    trend(kit) {
      const s = series.get(kit);
      const now = s?.[s.length - 1];
      const then = s?.[0];
      if (!now || !then || then.t > now.t - TREND_WINDOW_S) return 'steady';
      // Passing someone flips the sign: that is not the gap closing.
      if (Math.sign(now.gap) !== Math.sign(then.gap)) return 'steady';
      const shrank = Math.abs(then.gap) - Math.abs(now.gap);
      if (shrank > TREND_MIN_CHANGE_S) return 'closing';
      if (shrank < -TREND_MIN_CHANGE_S) return 'opening';
      return 'steady';
    },
    size: (kit) => series.get(kit)?.length ?? 0,
    clear: () => series.clear(),
  };
}
