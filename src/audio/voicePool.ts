/**
 * Tone refuses to start a source at or before the time it was last started
 * ("Start time must be strictly greater than previous start time"). A pooled one-shot
 * voice can be asked exactly that: a multi-note shot books it a few hundred ms ahead, then
 * the next shot arrives and wants it now. This picks the voice and the start time so that
 * never happens.
 */

/** The least a voice's next start may follow its last, seconds. */
export const START_GAP = 0.001;

/**
 * `lastStarts[i]` is when voice `i` was last booked to start (`-Infinity` if never).
 * Picks the voice idle the longest; if every voice is booked at or after `at`, the one
 * booked least far ahead, started just after it.
 */
export function claimVoice(
  lastStarts: readonly number[],
  at: number,
): { index: number; at: number } {
  let index = 0;
  for (let i = 1; i < lastStarts.length; i++) {
    if ((lastStarts[i] as number) < (lastStarts[index] as number)) index = i;
  }
  const last = lastStarts[index] as number;
  return { index, at: at > last ? at : last + START_GAP };
}

/**
 * The same rule for single synths driven by the music Part. A restarted loop, a transport
 * pause/resume or a tempo change can hand a synth a time at or before a note already booked
 * on it; `next` says when it may really start, and remembers it.
 */
export function startTracker() {
  const last = new Map<string, number>();
  return {
    next(voice: string, at: number): number {
      const prev = last.get(voice) ?? -Infinity;
      const start = at > prev ? at : prev + START_GAP;
      last.set(voice, start);
      return start;
    },
  };
}
