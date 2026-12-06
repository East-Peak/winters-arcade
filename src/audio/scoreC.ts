/**
 * The third tune, as plain data: fast, playful, major-key racing music in F
 * (F G A Bb C D E), with a few bluesy passing notes (Ab, B natural, Eb).
 *
 * Unlike the other two tunes, pitches here are semitones above the tonic of
 * the part's octave (F4 for the lead, F2 for the bass, F3 for the stabs), so a
 * blue note is just a number. Time is in sixteenths. Twenty-four bars: an A
 * section over I vi ii V7 / I IV ii V7, a contrasting B section that leans on
 * the subdominant and the dominant, the A hook again, then a rolling
 * turnaround whose bass climbs chromatically into the top of the loop.
 */
import { BAR, PARTS, midiToName, terrainMode, type Part, type ScoreEvent } from './score';

export const MAJOR_C: readonly number[] = [0, 2, 4, 5, 7, 9, 11];
/** Flat third, raised fourth, flat seventh: the notes the lead may lean on in passing. */
export const BLUE_NOTES: readonly number[] = [3, 6, 10];

export const LOOP_BARS_C = 24;
export const LOOP_STEPS_C = BAR * LOOP_BARS_C;

const F2 = 41;
const F3 = 53;
const F4 = 65;

const BPM_CLIMB = 132;
const BPM_FLAT = 150;
const BPM_DESCENT = 164;
const BPM_HURRY = 188;

export function targetBpmC(grade: number): number {
  const mode = terrainMode(grade);
  return mode === 'climb' ? BPM_CLIMB : mode === 'descent' ? BPM_DESCENT : BPM_FLAT;
}

export function hurryBpmC(): number {
  return BPM_HURRY;
}

export interface ChordC {
  /** Semitones above F. */
  root: number;
  quality: 'maj' | 'min' | 'dom';
}

const F: ChordC = { root: 0, quality: 'maj' };
const DM: ChordC = { root: 9, quality: 'min' };
const GM: ChordC = { root: 2, quality: 'min' };
const C7: ChordC = { root: 7, quality: 'dom' };
const BB: ChordC = { root: 5, quality: 'maj' };
const AM: ChordC = { root: 4, quality: 'min' };
const G7: ChordC = { root: 2, quality: 'dom' };

/** One chord a bar: F Dm Gm C7, F Bb Gm C7 | Bb Am Gm C7, Dm G7 C7 C7 | F Dm Gm C7, F Dm Gm C7. */
export const PROGRESSION_C: readonly ChordC[] = [
  F,
  DM,
  GM,
  C7,
  F,
  BB,
  GM,
  C7,
  BB,
  AM,
  GM,
  C7,
  DM,
  G7,
  C7,
  C7,
  F,
  DM,
  GM,
  C7,
  F,
  DM,
  GM,
  C7,
];

/** Slap-style bass: [step, semitones above the chord root, length]. Root, octave pops, fifth and flat seventh. */
const BASS_BAR: readonly (readonly [number, number, number])[] = [
  [0, 0, 2],
  [3, 12, 1],
  [4, 0, 1],
  [6, 7, 1],
  [8, 0, 2],
  [11, 12, 1],
  [12, 0, 1],
  [14, 10, 1],
  [15, 7, 1],
];

/** The last bar of the loop climbs C D Eb E instead, to land on F. */
const BASS_WALK: readonly (readonly [number, number, number])[] = [
  ...BASS_BAR.slice(0, 7),
  [13, 2, 1],
  [14, 3, 1],
  [15, 4, 1],
];

/** Off-beat stabs. */
const STAB_STEPS = [2, 6, 10, 14] as const;
const KICKS = [0, 6, 8, 11] as const;
const SNARES = [4, 12] as const;
const SNARE_FILL = [13, 14, 15] as const;

type HookNote = readonly [semitone: number | null, duration: number];

const A_SECTION: readonly (readonly HookNote[])[] = [
  [
    [12, 2],
    [null, 1],
    [7, 1],
    [12, 2],
    [16, 2],
    [null, 2],
    [14, 1],
    [12, 1],
    [9, 4],
  ],
  [
    [9, 2],
    [null, 1],
    [16, 1],
    [12, 2],
    [9, 2],
    [null, 2],
    [11, 1],
    [9, 1],
    [4, 4],
  ],
  [
    [14, 3],
    [17, 1],
    [21, 2],
    [17, 2],
    [14, 2],
    [null, 2],
    [9, 4],
  ],
  [
    [19, 2],
    [14, 2],
    [17, 2],
    [11, 2],
    [19, 2],
    [11, 1],
    [10, 1],
    [9, 2],
    [null, 2],
  ],
  [
    [12, 2],
    [null, 1],
    [7, 1],
    [12, 2],
    [16, 2],
    [null, 2],
    [19, 2],
    [16, 2],
    [12, 2],
  ],
  [
    [17, 2],
    [null, 1],
    [12, 1],
    [17, 2],
    [21, 2],
    [null, 2],
    [19, 2],
    [17, 1],
    [16, 1],
    [12, 2],
  ],
  [
    [14, 2],
    [21, 2],
    [17, 4],
    [19, 2],
    [17, 2],
    [14, 4],
  ],
  [
    [19, 1],
    [null, 1],
    [19, 1],
    [null, 1],
    [17, 2],
    [14, 2],
    [11, 2],
    [7, 2],
    [14, 2],
    [11, 2],
  ],
];

const B_SECTION: readonly (readonly HookNote[])[] = [
  [
    [17, 3],
    [21, 3],
    [17, 2],
    [12, 3],
    [17, 3],
    [null, 2],
  ],
  [
    [16, 3],
    [19, 3],
    [16, 2],
    [11, 3],
    [16, 3],
    [null, 2],
  ],
  [
    [14, 3],
    [17, 3],
    [14, 2],
    [9, 3],
    [14, 3],
    [null, 2],
  ],
  [
    [19, 2],
    [null, 2],
    [19, 2],
    [17, 2],
    [14, 2],
    [11, 2],
    [10, 1],
    [11, 1],
    [14, 2],
  ],
  [
    [21, 3],
    [16, 3],
    [21, 2],
    [24, 3],
    [21, 3],
    [null, 2],
  ],
  [
    [14, 2],
    [18, 2],
    [21, 2],
    [24, 2],
    [21, 2],
    [18, 2],
    [14, 2],
    [12, 2],
  ],
  [
    [19, 2],
    [null, 2],
    [23, 2],
    [19, 2],
    [17, 2],
    [14, 2],
    [11, 2],
    [null, 2],
  ],
  [
    [11, 1],
    [14, 1],
    [17, 1],
    [19, 1],
    [11, 1],
    [14, 1],
    [17, 1],
    [19, 1],
    [23, 2],
    [19, 2],
    [17, 2],
    [null, 2],
  ],
];

/** The turnaround: runs and a rolling C7 arpeggio that never lets the loop settle. */
const TURNAROUND: readonly (readonly HookNote[])[] = [
  [
    [19, 2],
    [16, 2],
    [12, 2],
    [16, 2],
    [19, 2],
    [16, 1],
    [17, 1],
    [19, 4],
  ],
  [
    [21, 2],
    [19, 2],
    [16, 2],
    [12, 2],
    [16, 2],
    [12, 2],
    [9, 4],
  ],
  [
    [17, 2],
    [14, 2],
    [17, 2],
    [21, 2],
    [19, 2],
    [17, 2],
    [14, 2],
    [null, 2],
  ],
  [
    [11, 1],
    [14, 1],
    [17, 1],
    [19, 1],
    [11, 1],
    [14, 1],
    [17, 1],
    [19, 1],
    [11, 1],
    [14, 1],
    [17, 1],
    [19, 1],
    [23, 2],
    [null, 2],
  ],
];

export const HOOK_C: readonly (readonly HookNote[])[] = [
  ...A_SECTION,
  ...B_SECTION,
  ...A_SECTION.slice(0, 4),
  ...TURNAROUND,
];

/** Expand the tables into one flat, time-sorted 24-bar loop in F major. */
export function expandLoopC(): ScoreEvent[] {
  const events: ScoreEvent[] = [];
  const tonic = midiToName(F4);
  const push = (part: Part, time: number, midi: number, duration: number) =>
    events.push({ part, time, note: midiToName(midi), duration });

  for (let bar = 0; bar < LOOP_BARS_C; bar++) {
    const t0 = bar * BAR;
    const { root, quality } = PROGRESSION_C[bar]!;
    const fill = bar % 8 === 7;

    for (const [step, off, len] of bar === LOOP_BARS_C - 1 ? BASS_WALK : BASS_BAR)
      push('bass', t0 + step, F2 + root + off, len);
    for (const s of STAB_STEPS) {
      push('arp', t0 + s, F3 + root + (quality === 'min' ? 3 : 4), 1);
      push('arpDouble', t0 + s, F3 + root + (quality === 'dom' ? 10 : 7), 1);
    }
    for (const s of KICKS) events.push({ part: 'kick', time: t0 + s, note: tonic, duration: 2 });
    for (const s of SNARES) events.push({ part: 'snare', time: t0 + s, note: tonic, duration: 2 });
    if (fill)
      for (const s of SNARE_FILL)
        events.push({ part: 'snare', time: t0 + s, note: tonic, duration: 1 });
    for (let s = 0; s < BAR; s++)
      events.push({ part: 'hat', time: t0 + s, note: tonic, duration: 1 });

    let t = t0;
    for (const [semitone, duration] of HOOK_C[bar]!) {
      if (semitone !== null) push('lead', t, F4 + semitone, duration);
      t += duration;
    }
  }

  const order = (p: Part) => PARTS.indexOf(p);
  return events.sort((a, b) => a.time - b.time || order(a.part) - order(b.part));
}
