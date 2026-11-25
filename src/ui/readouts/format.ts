/** Text for the race-reading graphics. Pure, so every rounding rule is tested. */
import type { EffortState } from '../../game/readout';

const MINUS = '−';

/** 0.08 → "+8%", −0.12 → "−12%", anything under half a percent → "0%". */
export function formatGradient(grade: number): string {
  const pct = Math.round(grade * 100) || 0;
  return pct > 0 ? `+${pct}%` : pct < 0 ? `${MINUS}${-pct}%` : '0%';
}

/** Steep up reads hot, steep down reads cool; judged on the number the rider sees. */
export function gradientTone(grade: number): 'hot' | 'sky' | '' {
  const pct = Math.round(grade * 100);
  return pct >= 6 ? 'hot' : pct <= -6 ? 'sky' : '';
}

/** "KOM 320 m" until the summit, "FINISH 640 m" after; rounded to 10 m. */
export function formatDistance(toKom: number | null, toFinish: number): string {
  const ten = (m: number): number => Math.round(Math.max(0, m) / 10) * 10;
  return toKom !== null ? `KOM ${ten(toKom)} m` : `FINISH ${ten(toFinish)} m`;
}

/** Signed seconds, one decimal; a gap that rounds to nothing carries no sign. */
export function formatRiderGap(seconds: number): string {
  const tenths = Math.round(seconds * 10);
  if (tenths === 0) return '0.0';
  const text = (Math.abs(tenths) / 10).toFixed(1);
  return tenths > 0 ? `+${text}` : `${MINUS}${text}`;
}

export function formatGapAhead(gapAhead: number | null): string {
  return gapAhead === null ? 'LEADING' : `GAP ${formatRiderGap(gapAhead)} s`;
}

/** The off-the-front headline: whole seconds rounded down, never under 2. */
export function formatTag(seconds: number, isPlayer: boolean): string {
  const s = Math.max(2, Math.floor(seconds));
  return isPlayer ? `YOU'RE AWAY +${s} s` : `+${s} s OFF THE FRONT`;
}

/** A rider winding up shows the flame early: that is the attack tell. */
export function effortKey(effort: EffortState, windUp: boolean): EffortState {
  return windUp ? 'rivet' : effort;
}
