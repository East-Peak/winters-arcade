import index from '../../courses-src/rings.index.json';
import { ringFor } from '../courseRing/ringFor';
import { calendar, type Race } from './calendar';
import { raceState, type PlayerProgress, type UnlockRules } from './state';

/** Zero-based index into the supplied entries (the calendar by default). */
export function drawingEntry(
  n: number,
  progress?: PlayerProgress,
  rules?: UnlockRules,
  entries: readonly Race[] = calendar,
) {
  const race = entries[n];
  if (!race) return undefined;
  return {
    race,
    ring: race.ringId === null ? null : ringFor(race.ringId),
    status: raceState(race, progress, rules),
    zTopM: index.maxHeightM,
  };
}
