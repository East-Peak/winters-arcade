/**
 * Tone refuses to start a source at or before the time it was last started
 * ("Start time must be strictly greater than previous start time"). A pooled one-shot
 * voice can be asked exactly that: a multi-note shot books it a few hundred ms ahead, then
 * the next shot arrives and wants it now. This picks the voice and the start time so that
 * never happens.
 */

/**
 * How far past the context's clock a late start is lifted, seconds. The audio clock runs on its own
 * thread and can tick on between the read a start is chosen from and the read Tone clamps it with; a
 * start lifted to exactly "now" is then clamped up to the later reading, and the next one, chosen from
 * that same reading, lands on the very same instant (Tone throws). A margin over a render quantum keeps
 * the choice beyond anything Tone's clamp can reach.
 */
export const CLAMP_MARGIN = 0.01;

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
  /** The context's clock: Tone clamps a past start up to it, which must not make two starts equal. */
  now = -Infinity,
): { index: number; at: number } {
  let index = 0;
  for (let i = 1; i < lastStarts.length; i++) {
    if ((lastStarts[i] as number) < (lastStarts[index] as number)) index = i;
  }
  const last = lastStarts[index] as number;
  const wanted = Math.max(at, now + CLAMP_MARGIN);
  return { index, at: wanted > last ? wanted : last + START_GAP };
}

/**
 * The same rule for single synths driven by the music Part. A restarted loop, a transport
 * pause/resume or a tempo change can hand a synth a time at or before a note already booked
 * on it, or (after a stall) several times already past; `next` says when it may really start,
 * and remembers it.
 */
export function startTracker() {
  const last = new Map<string, number>();
  return {
    next(voice: string, at: number, now = -Infinity): number {
      const prev = last.get(voice) ?? -Infinity;
      // Tone clamps a start in the past up to the context clock and then refuses an equal one,
      // so a stalled thread's stale notes are lifted to the clock here, one gap apart.
      const wanted = Math.max(at, now + CLAMP_MARGIN);
      const start = wanted > prev ? wanted : prev + START_GAP;
      last.set(voice, start);
      return start;
    },
  };
}
