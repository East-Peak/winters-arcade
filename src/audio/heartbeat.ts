/**
 * The heart's sound as pure data: one beat is a soft double thump (a lub, then a quieter, lower
 * dub). The backend only has to voice the notes, on a bus of its own: the heart is not a
 * one-shot, so it never ducks the music and shares no voice with the boost's thump.
 */

export interface HeartNote {
  /** Seconds after the beat. */
  readonly at: number;
  readonly freq: number;
  readonly duration: number;
  /** 0..1, the strike's strength. */
  readonly gain: number;
}

/** The dub follows the lub by this long, or by this share of the period when the heart races. */
const DUB_AFTER = 0.16;
const DUB_SHARE = 0.4;
// High enough for laptop and phone speakers to voice: at 70 and 56 Hz Stuart heard nothing.
const LUB = { freq: 110, duration: 0.12 };
const DUB = { freq: 88, duration: 0.1, gain: 0.7 };

/** The notes of one beat at `loudness` (0..1), for a heart beating once per `period` seconds. */
export function heartPair(loudness: number, period: number): readonly HeartNote[] {
  if (!(loudness > 0)) return [];
  const gain = Math.min(1, loudness);
  const dubAt = Math.min(DUB_AFTER, DUB_SHARE * period);
  return [
    { at: 0, freq: LUB.freq, duration: LUB.duration, gain },
    { at: dubAt, freq: DUB.freq, duration: DUB.duration, gain: gain * DUB.gain },
  ];
}
