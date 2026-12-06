/**
 * The second tune, as plain data: bright, major-key synth-pop for a sports
 * broadcast feel. Original music in D major (D E F# G A B C#).
 *
 * Pitches are scale degrees (0 = the tonic of the part's octave, 7 = an octave
 * up); they become note names only in `expandLoopB`. Time is in sixteenths.
 * Twenty-four bars: an A section (a fanfare hook over D, F#m, G, A, then D, Bm,
 * G, A), a contrasting B section that climbs through G, A, Bm, F#m, G, Em and
 * builds on A, and the A section again with a longer run into the turn.
 */
import {
  BAR,
  degreeToMidi,
  midiToName,
  terrainMode,
  type Part,
  type ScoreEvent,
  PARTS,
} from './score';

export const MAJOR: readonly number[] = [0, 2, 4, 5, 7, 9, 11];

export const LOOP_BARS_B = 24;
export const LOOP_STEPS_B = BAR * LOOP_BARS_B;

const D2 = 38;
const D4 = 62;

const BPM_CLIMB = 110;
const BPM_FLAT = 124;
const BPM_DESCENT = 140;
const BPM_HURRY = 168;

export function targetBpmB(grade: number): number {
  const mode = terrainMode(grade);
  return mode === 'climb' ? BPM_CLIMB : mode === 'descent' ? BPM_DESCENT : BPM_FLAT;
}

export function hurryBpmB(): number {
  return BPM_HURRY;
}

/** Chord root (a degree of D major) for each bar: I iii IV V, I vi IV V | IV V vi iii, IV ii V V | A again. */
export const PROGRESSION_B: readonly number[] = [
  0, 2, 3, 4, 0, 5, 3, 4, 3, 4, 5, 2, 3, 1, 4, 4, 0, 2, 3, 4, 0, 5, 3, 4,
];

/** Bass bar: sixteenths, root pumped against its octave, a fifth before the turn (offsets from the root). */
const BASS_BAR = [0, 7, 0, 0, 7, 0, 0, 7, 0, 7, 0, 0, 7, 0, 4, 7] as const;

/** Arp offsets from the chord root: the main layer on the eighths, the double in the gaps. */
const ARP_MAIN = [0, 2, 4, 7, 9, 7, 4, 2] as const;
const ARP_DOUBLE = [4, 7, 9, 7, 4, 2, 4, 7] as const;

/** Drum machine: kick on one, three and the "and" of three; snare on the backbeat; hats on the eighths. */
const KICKS = [0, 8, 10] as const;
const SNARES = [4, 12] as const;
const SNARE_FILL = [13, 14, 15] as const;

type HookNote = readonly [degree: number | null, duration: number];

/** The lead, bar by bar (degree 0 = D4; 7 = D5). Null is a rest. Each bar sums to 16. */
const FANFARE: readonly HookNote[] = [
  [4, 2],
  [7, 2],
  [9, 6],
  [7, 2],
  [9, 2],
  [11, 2],
];

const A_SECTION: readonly (readonly HookNote[])[] = [
  FANFARE,
  [
    [11, 4],
    [9, 2],
    [7, 2],
    [9, 6],
    [null, 2],
  ],
  [
    [7, 2],
    [7, 2],
    [10, 4],
    [9, 2],
    [7, 2],
    [5, 4],
  ],
  [
    [8, 6],
    [6, 2],
    [4, 4],
    [null, 4],
  ],
  FANFARE,
  [
    [12, 4],
    [9, 2],
    [7, 2],
    [5, 4],
    [7, 4],
  ],
  [
    [10, 3],
    [7, 3],
    [5, 2],
    [7, 4],
    [null, 4],
  ],
  [
    [4, 4],
    [6, 2],
    [8, 2],
    [11, 4],
    [8, 2],
    [6, 2],
  ],
];

const B_SECTION: readonly (readonly HookNote[])[] = [
  [
    [5, 4],
    [null, 2],
    [5, 2],
    [7, 2],
    [10, 4],
    [null, 2],
  ],
  [
    [11, 6],
    [10, 2],
    [8, 2],
    [6, 6],
  ],
  [
    [12, 4],
    [9, 4],
    [12, 2],
    [14, 2],
    [null, 4],
  ],
  [
    [13, 6],
    [11, 2],
    [9, 4],
    [11, 4],
  ],
  [
    [10, 2],
    [12, 2],
    [14, 4],
    [12, 2],
    [10, 2],
    [12, 4],
  ],
  [
    [12, 4],
    [10, 2],
    [8, 2],
    [10, 4],
    [12, 4],
  ],
  [
    [11, 2],
    [11, 2],
    [13, 2],
    [11, 2],
    [8, 2],
    [11, 2],
    [13, 2],
    [15, 2],
  ],
  [
    [15, 6],
    [13, 2],
    [11, 2],
    [13, 2],
    [null, 4],
  ],
];

/** The closing bar of the last A section: a run up the A chord instead of the first pass's turn. */
const RUN_UP: readonly HookNote[] = [
  [4, 2],
  [6, 2],
  [8, 2],
  [11, 2],
  [13, 2],
  [15, 2],
  [13, 2],
  [11, 2],
];

export const HOOK_B: readonly (readonly HookNote[])[] = [
  ...A_SECTION,
  ...B_SECTION,
  ...A_SECTION.slice(0, 7),
  RUN_UP,
];

/** Expand the tables into one flat, time-sorted 24-bar loop in D major. */
export function expandLoopB(): ScoreEvent[] {
  const events: ScoreEvent[] = [];
  const tonic = midiToName(D4);
  const note = (degree: number, base: number) => midiToName(degreeToMidi(degree, base, MAJOR));
  const push = (part: Part, time: number, name: string, duration: number) =>
    events.push({ part, time, note: name, duration });

  for (let bar = 0; bar < LOOP_BARS_B; bar++) {
    const t0 = bar * BAR;
    const root = PROGRESSION_B[bar]!;
    const fill = bar % 8 === 7;

    BASS_BAR.forEach((off, i) => push('bass', t0 + i, note(root + off, D2), 1));
    ARP_MAIN.forEach((off, i) => push('arp', t0 + i * 2, note(root + off, D4), 1));
    ARP_DOUBLE.forEach((off, i) => push('arpDouble', t0 + i * 2 + 1, note(root + off, D4), 1));
    for (const s of KICKS) push('kick', t0 + s, tonic, 2);
    for (const s of SNARES) push('snare', t0 + s, tonic, 2);
    if (fill) for (const s of SNARE_FILL) push('snare', t0 + s, tonic, 1);
    for (let s = 0; s < BAR; s += 2) push('hat', t0 + s, tonic, 1);

    let t = t0;
    for (const [degree, duration] of HOOK_B[bar]!) {
      if (degree !== null) push('lead', t, note(degree, D4), duration);
      t += duration;
    }
  }

  const order = (p: Part) => PARTS.indexOf(p);
  return events.sort((a, b) => a.time - b.time || order(a.part) - order(b.part));
}
