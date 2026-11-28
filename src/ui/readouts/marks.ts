/**
 * What the course strip and the minimap mark besides the feed, the KOM and the line: launch pads
 * and primes. The two surfaces draw from a LIST of marks handed to them, never from the course
 * itself, so a prime that is not in the list is not drawn (a surprise prime joins the list at its
 * bell). Pure: the words and the rules for when they show live here, the painting elsewhere.
 */
import { GAME } from '../../game/config';
import { SURPRISE_PRIME_ID } from '../../game/racePrimes';
import { occurrences, type CourseDefinition } from '../../track/course';
import { STRIP } from '../copy';

/** A mark, in race distance: a pad is a stretch of road, a prime a line across it. */
export type StripMark =
  | { readonly kind: 'pad'; readonly id: string; readonly from: number; readonly to: number }
  | { readonly kind: 'prime'; readonly id: string; readonly at: number };

/** The pads and the set primes of a course, one per showing. The caller adds any surprise prime. */
export function courseMarks(course: CourseDefinition): StripMark[] {
  return [
    ...occurrences(course, 'pad').map((p): StripMark => ({
      kind: 'pad',
      id: p.occurrence,
      from: p.from,
      to: p.to,
    })),
    ...occurrences(course, 'prime').map((p): StripMark => ({
      kind: 'prime',
      id: p.occurrence,
      at: p.at,
    })),
  ];
}

/** The surprise prime's mark: handed to the strip and the minimap only once its bell has rung. */
export function surpriseMark(at: number): StripMark {
  return { kind: 'prime', id: `${SURPRISE_PRIME_ID}#0`, at };
}

/** A prime the bell has rung for and nobody has won: the strip counts down to its line. */
export interface PrimeCall {
  readonly id: string;
  /** From the player to the line, metres. */
  readonly metres: number;
}

/**
 * The prime to announce: one in the list whose bell the leading rider has passed, that is not yet
 * won and whose line the player has not crossed. The nearest if there are two.
 */
export function primeCall(
  marks: readonly StripMark[],
  state: { readonly s: number; readonly lead: number; readonly won: readonly string[] },
): PrimeCall | null {
  let best: PrimeCall | null = null;
  for (const m of marks) {
    if (m.kind !== 'prime' || state.won.includes(m.id)) continue;
    if (state.lead < m.at - GAME.prime.announce || state.s >= m.at) continue;
    if (best === null || m.at - state.s < best.metres) best = { id: m.id, metres: m.at - state.s };
  }
  return best;
}

const toTen = (metres: number): number => Math.round(Math.max(0, metres) / 10) * 10;

/** "PRIME IN 300 m", to the nearest 10 m. */
export const primeCallText = (metres: number): string => `${STRIP.primeIn} ${toTen(metres)} m`;

/** A rider with a boost is told of a pad this far out: about five seconds at race speed. */
export const PAD_CALL_M = 150;

/** Metres to the start of the next pad, when it is within `PAD_CALL_M`; null on a pad or past all. */
export function padAhead(marks: readonly StripMark[], s: number): number | null {
  let best: number | null = null;
  for (const m of marks) {
    if (m.kind !== 'pad') continue;
    const ahead = m.from - s;
    if (ahead > 0 && ahead <= PAD_CALL_M && (best === null || ahead < best)) best = ahead;
  }
  return best;
}

/** Is the rider on a pad? */
export function onPad(marks: readonly StripMark[], s: number): boolean {
  return marks.some((m) => m.kind === 'pad' && s >= m.from && s <= m.to);
}

/** What the strip's head says in place of the next landmark. */
export type Headline =
  | { readonly kind: 'dist' }
  | { readonly kind: 'prime' | 'pad'; readonly label: string; readonly value: string };

/**
 * A prime call comes first; a pad is announced only to a rider who has a boost to light on it,
 * on the way in and again while on it.
 */
export function headline(state: {
  readonly call: PrimeCall | null;
  readonly padIn: number | null;
  readonly onPad?: boolean;
  readonly boosts: number;
}): Headline {
  if (state.call)
    return { kind: 'prime', label: STRIP.primeIn, value: `${toTen(state.call.metres)} m` };
  if (state.padIn !== null && state.boosts > 0)
    return { kind: 'pad', label: STRIP.padAhead, value: `${toTen(state.padIn)} m` };
  if (state.onPad && state.boosts > 0)
    return { kind: 'pad', label: STRIP.padOn, value: STRIP.padGain };
  return { kind: 'dist' };
}
