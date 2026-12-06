/** Text for the race-reading graphics. Pure, so every rounding rule is tested. */

const MINUS = '\u2212';
const DASH = '\u2014';

/** Half away from zero on both sides, so +x and −x always round alike. */
const round = (x: number): number => Math.sign(x) * Math.round(Math.abs(x));

/** 0.08 → "+8%", −0.12 → "−12%", anything under half a percent → "0%". */
export function formatGradient(grade: number): string {
  if (!Number.isFinite(grade)) return DASH;
  const pct = round(grade * 100);
  return pct > 0 ? `+${pct}%` : pct < 0 ? `${MINUS}${-pct}%` : '0%';
}

/** Steep up reads hot, steep down reads cool; judged on the number the rider sees. */
export function gradientTone(grade: number): 'hot' | 'sky' | '' {
  const pct = round(grade * 100);
  return pct >= 6 ? 'hot' : pct <= -6 ? 'sky' : '';
}

/** "KOM IN" 320 m until the summit, "FINISH IN" 640 m after; rounded to 10 m. */
export function distanceParts(
  toKom: number | null,
  toFinish: number,
): { label: string; value: string } {
  const ten = (m: number): string =>
    Number.isFinite(m) ? `${Math.round(Math.max(0, m) / 10) * 10} m` : DASH;
  return toKom !== null
    ? { label: 'KOM IN', value: ten(toKom) }
    : { label: 'FINISH IN', value: ten(toFinish) };
}

/** Quantised keys: compare these first, and only format when one moves. */
export const gradeKey = (grade: number): number => round(grade * 100);
export const gapKey = (seconds: number): number =>
  Number.isFinite(seconds) ? round(seconds * 10) : Number.NaN;
export const distanceKey = (toKom: number | null, toFinish: number): number => {
  const m = toKom ?? toFinish;
  const tens = Number.isFinite(m) ? Math.round(Math.max(0, m) / 10) : Number.NaN;
  return toKom === null ? -1 - tens : tens;
};
/** Unsigned seconds to one decimal ("2.1"); never "-0.0", an em dash when not a number. */
export function formatSeconds(seconds: number): string {
  if (!Number.isFinite(seconds)) return DASH;
  return (Math.abs(round(seconds * 10)) / 10).toFixed(1);
}

/**
 * A gap to you, signed: + up the road, − behind. Under a minute it is seconds with one decimal
 * ("+12.5s"); from a minute up it is minutes and seconds ("+1:05", "−5:00"), as the tick labels
 * read, so the longest label stays short. '' when there is no real gap; never a signed zero.
 */
export function formatGap(seconds: number): string {
  if (!Number.isFinite(seconds)) return '';
  const tenths = Math.abs(round(seconds * 10)) / 10;
  if (tenths === 0) return '0.0s';
  const sign = seconds > 0 ? '+' : MINUS;
  if (tenths < 60) return `${sign}${tenths.toFixed(1)}s`;
  const whole = Math.round(Math.abs(seconds));
  return `${sign}${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}
