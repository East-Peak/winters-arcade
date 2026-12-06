/**
 * How far the lane reaches. The scale is linear at every moment, but its range steps through a
 * few sizes to fit the race: a bunch you can tell apart when the field is tight, a group three
 * minutes up the road still on the lane when it is not. Display only, on race time, so the same
 * frames always give the same zoom.
 */
import { AHEAD_ROOM, BEHIND_ROOM } from './bunch';

/** Seconds from you to the top of the lane. */
export const RANGES = [3, 8, 20, 60, 180] as const;
/** The farthest rider sits at most 1 / HEADROOM of the way to the lane end. */
export const HEADROOM = 1.15;
/** Everything must have fitted the smaller range this long (race seconds) before it zooms in. */
export const ZOOM_IN_AFTER_S = 3;
/**
 * Zooming in needs clear room: the farthest rider must fill at most this share of the smaller
 * range (HEADROOM already keeps 15% off the edge; this keeps a further margin). Zooming out
 * stays immediate at the edge, so a gap hovering there cannot step out, in, out again.
 */
export const ZOOM_IN_FILL = 0.8;
/** A change of range eases over this long (race seconds). */
export const EASE_S = 0.4;

/** The range a rider at `gap` seconds needs: behind you the lane is shorter, so it needs more. */
function needed(gap: number): number {
  return Math.abs(gap) * HEADROOM * (gap < 0 ? AHEAD_ROOM / BEHIND_ROOM : 1);
}

/** The farthest need of any rider; gaps that are not numbers are ignored. */
const farthest = (gaps: readonly number[]): number =>
  gaps.reduce((far, g) => (Number.isFinite(g) ? Math.max(far, needed(g)) : far), 0);

/** The smallest range holding `need`; past the largest, the largest (and the rest pins). */
const rangeFor = (need: number): number =>
  RANGES.find((r) => r >= need) ?? (RANGES[RANGES.length - 1] as number);

/** The smallest range that holds the farthest rider on either side with 15% to spare. */
export const fitRange = (gaps: readonly number[]): number => rangeFor(farthest(gaps));

/** The range everything would fit with ZOOM_IN_FILL to spare: what zooming in is judged on. */
const roomyRange = (need: number): number => rangeFor(need / ZOOM_IN_FILL);

const STEPS: Record<number, readonly number[]> = {
  3: [1, 2],
  8: [2, 4, 6],
  20: [5, 10, 15],
  60: [15, 30, 45],
  180: [60, 120],
};

/** "5s" below a minute, "1:00" from there. */
export function tickLabel(t: number): string {
  const s = Math.abs(t);
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export interface Tick {
  readonly t: number;
  readonly label: string;
}

/** The ticks of a range, both sides, only those that fall on the lane. Behind first. */
export function ticksFor(range: number): Tick[] {
  const behindReach = (range * BEHIND_ROOM) / AHEAD_ROOM;
  const steps = STEPS[range] ?? [];
  const at = (t: number): Tick => ({ t, label: tickLabel(t) });
  return [
    ...steps
      .filter((t) => t <= behindReach)
      .reverse()
      .map((t) => at(-t)),
    ...steps.filter((t) => t <= range).map(at),
  ];
}

export interface Zoom {
  /** One frame: the gaps of everyone drawn at race time `time`. Returns the range to draw with. */
  update(time: number, gaps: readonly number[]): number;
  /** The range it is settling on. */
  target(): number;
  reset(): void;
}

export function createZoom(): Zoom {
  let target = Number.NaN;
  let from = Number.NaN;
  let changedAt = 0;
  let lastTime = Number.NEGATIVE_INFINITY;
  /** While everything fits a smaller range: since when, and the farthest need seen meanwhile. */
  let calm: { since: number; need: number } | null = null;

  const shown = (time: number): number => {
    const k = Math.min(1, Math.max(0, (time - changedAt) / EASE_S));
    return from + (target - from) * k;
  };
  const retarget = (range: number, time: number): void => {
    from = shown(time);
    target = range;
    changedAt = time;
  };
  const reset = (): void => {
    target = Number.NaN;
    calm = null;
    lastTime = Number.NEGATIVE_INFINITY;
  };

  return {
    update(time, gaps) {
      // A clock that goes backwards is a new race.
      if (time < lastTime) reset();
      lastTime = time;
      const need = farthest(gaps);
      const fit = rangeFor(need);
      const roomy = roomyRange(need);
      if (Number.isNaN(target)) {
        target = from = fit;
        changedAt = time;
        return target;
      }
      if (fit > target) {
        retarget(fit, time);
        calm = null;
      } else if (roomy < target) {
        calm = calm
          ? { since: calm.since, need: Math.max(calm.need, need) }
          : { since: time, need };
        if (time - calm.since >= ZOOM_IN_AFTER_S) {
          const smaller = roomyRange(calm.need);
          if (smaller < target) retarget(smaller, time);
          calm = null;
        }
      } else {
        calm = null;
      }
      return shown(time);
    },
    target: () => target,
    reset,
  };
}
