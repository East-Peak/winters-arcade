import { refCue, refSees } from '../game/refGamble';
import type { RefRule } from '../game/config';

/** Display-only two-second warning. The race's sight and penalty rules are untouched. */
export function refDisplay(
  mode: RefRule | undefined,
  offset: number,
  velocity: number,
  d: number,
  s: number,
) {
  if (mode !== 'gamble') return undefined;
  const cue = refCue(offset, velocity);
  const next = offset + velocity * 2;
  const soon = Math.min(offset, next) <= 15 && Math.max(offset, next) >= -60;
  const state = refSees(offset) ? 'WATCHING' : soon ? 'APPROACHING' : 'CLEAR';
  return {
    ...cue,
    state,
    danger: state === 'WATCHING' && Math.abs(d) >= 0.08 && Math.abs(d) <= 0.22,
    lesson: s < 300,
  } as const;
}
