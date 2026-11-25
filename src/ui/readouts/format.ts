/** Text for the race-reading graphics. Pure, so every rounding rule is tested. */
import type { EffortState } from '../../game/readout';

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

/** "KOM 320 m" until the summit, "FINISH 640 m" after; rounded to 10 m. */
export function formatDistance(toKom: number | null, toFinish: number): string {
  const ten = (m: number): string =>
    Number.isFinite(m) ? `${Math.round(Math.max(0, m) / 10) * 10} m` : DASH;
  return toKom !== null ? `KOM ${ten(toKom)}` : `FINISH ${ten(toFinish)}`;
}

/** Signed seconds, one decimal; a gap that rounds to nothing carries no sign. */
export function formatRiderGap(seconds: number): string {
  if (!Number.isFinite(seconds)) return DASH;
  const tenths = round(seconds * 10);
  if (tenths === 0) return '0.0';
  const text = (Math.abs(tenths) / 10).toFixed(1);
  return tenths > 0 ? `+${text}` : `${MINUS}${text}`;
}

export function formatGapAhead(gapAhead: number | null): string {
  if (gapAhead === null) return 'LEADING';
  return Number.isFinite(gapAhead) ? `GAP ${formatRiderGap(gapAhead)} s` : `GAP ${DASH}`;
}

/** Short-landscape strip suffix: "· +1.2 s" while a rider is up the road within 9.9 s, else empty. */
export function formatGapInline(gapAhead: number | null): string {
  if (gapAhead === null || !Number.isFinite(gapAhead) || round(gapAhead * 10) > 99) return '';
  return `\u00b7 ${formatRiderGap(gapAhead)} s`;
}

/** The off-the-front headline: whole seconds rounded down, never under 2. */
export function formatTag(seconds: number, isPlayer: boolean): string {
  if (!Number.isFinite(seconds)) return isPlayer ? `YOU'RE AWAY ${DASH}` : `${DASH} OFF THE FRONT`;
  const s = Math.max(2, Math.floor(seconds));
  return isPlayer ? `YOU'RE AWAY +${s} s` : `+${s} s OFF THE FRONT`;
}

/** A rider winding up shows the flame early: that is the attack tell. */
export function effortKey(effort: EffortState, windUp: boolean): EffortState {
  return windUp ? 'rivet' : effort;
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
export const gapAheadKey = (seconds: number | null): number =>
  seconds === null ? Number.NEGATIVE_INFINITY : gapKey(seconds);
