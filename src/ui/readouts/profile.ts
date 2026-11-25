/** Elevation-strip maths: the slice's profile as an SVG line, and where a distance sits on it. */

export interface ProfileSample {
  readonly s: number;
  readonly y: number;
}

export interface ProfileFrame {
  /** Highest point of the profile, in percent of the strip height from the top. */
  readonly top: number;
  /** Lowest point, same units. */
  readonly bottom: number;
}

export interface Profile {
  /** Distance → percent across the strip, clamped to the ends. */
  xAt(s: number): number;
  /** Distance → percent down the strip, on the profile line (interpolated). */
  yAt(s: number): number;
  /** Closed shape under the line, for the fill. SVG `points`, viewBox 0 0 100 100. */
  readonly polygon: string;
  /** The ridge line alone, for the stroke. */
  readonly line: string;
}

const round1 = (n: number): number => Math.round(n * 10) / 10;

export function createProfile(
  samples: readonly ProfileSample[],
  length: number,
  frame: ProfileFrame,
): Profile {
  const mid = (frame.top + frame.bottom) / 2;
  let lo = Infinity;
  let hi = -Infinity;
  for (const p of samples) {
    lo = Math.min(lo, p.y);
    hi = Math.max(hi, p.y);
  }
  const range = hi - lo;
  const toY = (elevation: number): number =>
    range > 0 ? frame.bottom - ((elevation - lo) / range) * (frame.bottom - frame.top) : mid;
  const xAt = (s: number): number => (Math.min(Math.max(s, 0), length) / length) * 100;

  const yAt = (s: number): number => {
    const first = samples[0];
    const last = samples[samples.length - 1];
    if (!first || !last) return mid;
    if (s <= first.s) return toY(first.y);
    if (s >= last.s) return toY(last.y);
    let a = 0;
    let b = samples.length - 1;
    while (b - a > 1) {
      const m = (a + b) >> 1;
      if ((samples[m] as ProfileSample).s <= s) a = m;
      else b = m;
    }
    const p = samples[a] as ProfileSample;
    const q = samples[b] as ProfileSample;
    const f = (s - p.s) / (q.s - p.s);
    return toY(p.y + (q.y - p.y) * f);
  };

  const line = samples.map((p) => `${round1(xAt(p.s))},${round1(toY(p.y))}`).join(' ');
  return { xAt, yAt, line, polygon: line ? `${line} 100,100 0,100` : '' };
}
