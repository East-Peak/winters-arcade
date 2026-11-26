/**
 * The tune, as plain data, and the pure functions that expand it.
 *
 * Original music in A mixolydian (A B C# D E F# G). Pitches are written as
 * scale degrees (0 = A, 1 = B, 2 = C#, ... 7 = A an octave up, -1 = G below)
 * and become note names only in `expandLoop`. Time is counted in sixteenths.
 */

export type Part = 'bass' | 'lead' | 'arp' | 'arpDouble' | 'kick' | 'snare' | 'hat';
export type Section = 'feed' | 'climb' | 'descent';
export type TerrainMode = 'climb' | 'flat' | 'descent';

export interface ScoreEvent {
  part: Part;
  /** Start, in sixteenths from the top of the loop. */
  time: number;
  /** Note name in A mixolydian (percussion carries the tonic). */
  note: string;
  /** Length in sixteenths. */
  duration: number;
}

export interface Layers {
  hats: boolean;
  arpDouble: boolean;
}

export const PARTS: readonly Part[] = ['bass', 'lead', 'arp', 'arpDouble', 'kick', 'snare', 'hat'];

export const BAR = 16;
export const LOOP_BARS = 16;
export const LOOP_STEPS = BAR * LOOP_BARS;

/** Semitones above the tonic for each mixolydian degree. */
export const MIXOLYDIAN: readonly number[] = [0, 2, 4, 5, 7, 9, 10];

const A2 = 45;
const A3 = 57;
const A4 = 69;

const BPM_CLIMB = 112;
const BPM_FLAT = 132;
const BPM_DESCENT = 156;
const BPM_PER_SECOND = 12;
/** Under the red kite the music hurries, whatever the road is doing. */
export const HURRY_BPM = 186;
const GRADE_BAND = 3;

// --- terrain -------------------------------------------------------------

export function terrainMode(grade: number): TerrainMode {
  if (grade > GRADE_BAND) return 'climb';
  if (grade < -GRADE_BAND) return 'descent';
  return 'flat';
}

export function targetBpm(grade: number): number {
  const mode = terrainMode(grade);
  return mode === 'climb' ? BPM_CLIMB : mode === 'descent' ? BPM_DESCENT : BPM_FLAT;
}

/** Linear ease toward the target; never overshoots, independent of frame rate. */
export function easeBpm(current: number, target: number, dt: number): number {
  if (!(dt > 0)) return current;
  const step = BPM_PER_SECOND * dt;
  if (Math.abs(target - current) <= step) return target;
  return current + Math.sign(target - current) * step;
}

export function layersFor(mode: TerrainMode): Layers {
  return { hats: mode !== 'climb', arpDouble: mode === 'descent' };
}

/** Semitones the whole tune is lifted for a section: the descent is a whole tone up. */
export function transpose(section: Section): number {
  return section === 'descent' ? 2 : 0;
}

// --- pitch ---------------------------------------------------------------

const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;

export function midiToName(midi: number): string {
  return `${NAMES[((midi % 12) + 12) % 12]}${Math.floor(midi / 12) - 1}`;
}

export function noteToMidi(note: string): number {
  const m = /^([A-G]#?)(-?\d+)$/.exec(note);
  if (!m) throw new Error(`bad note name: ${note}`);
  const pitch = NAMES.indexOf(m[1] as (typeof NAMES)[number]);
  // E# and B# match the pattern but are not names this table spells.
  if (pitch < 0) throw new Error(`bad note name: ${note}`);
  return pitch + (Number(m[2]) + 1) * 12;
}

export function midiToFreq(midi: number): number {
  return 440 * 2 ** ((midi - 69) / 12);
}

/** Scale degree (any integer; 7 = octave up) to midi, given the midi of degree 0. */
export function degreeToMidi(degree: number, tonic: number): number {
  const octave = Math.floor(degree / 7);
  return tonic + octave * 12 + MIXOLYDIAN[degree - octave * 7]!;
}

// --- the tune ------------------------------------------------------------

/** Chord roots (degrees) for one 4-bar phrase: A A G D. The last bar of the loop turns round on E. */
const PHRASE_ROOTS = [0, 0, -1, -4] as const;
const TURNAROUND_ROOT = -3;

function rootOfBar(bar: number): number {
  return bar === LOOP_BARS - 1 ? TURNAROUND_ROOT : PHRASE_ROOTS[bar % 4]!;
}

/** Bass bar: eighths on root / fifth with octave pops (offsets from the chord root). */
const BASS_BAR = [0, 0, 7, 0, 4, 0, 7, 4] as const;

/** Arp offsets from the chord root; main layer on the off-beat eighths, double between them. */
const ARP_MAIN = [0, 2, 4, 7] as const;
const ARP_DOUBLE = [2, 4, 7, 4] as const;

type HookNote = readonly [degree: number | null, duration: number];

/** The 4-bar lead hook, bar by bar. Null degree is a rest. Each bar sums to 16. */
export const HOOK: readonly (readonly HookNote[])[] = [
  [
    [4, 3],
    [2, 3],
    [4, 2],
    [5, 2],
    [4, 2],
    [2, 2],
    [null, 2],
  ],
  [
    [5, 3],
    [4, 3],
    [2, 2],
    [4, 4],
    [null, 4],
  ],
  [
    [6, 3],
    [4, 3],
    [6, 2],
    [7, 2],
    [6, 2],
    [4, 2],
    [null, 2],
  ],
  [
    [5, 2],
    [3, 2],
    [5, 2],
    [7, 4],
    [6, 2],
    [5, 2],
    [4, 2],
  ],
];

/** The variation: the same hook, but the last bar climbs to C# instead. */
export const HOOK_VARIATION_LAST_BAR: readonly HookNote[] = [
  [4, 2],
  [5, 2],
  [7, 2],
  [9, 4],
  [7, 2],
  [5, 2],
  [4, 2],
];

function hookBar(phrase: number, barInPhrase: number): readonly HookNote[] {
  return phrase === 3 && barInPhrase === 3 ? HOOK_VARIATION_LAST_BAR : HOOK[barInPhrase]!;
}

/** Expand the tables into one flat, time-sorted 16-bar loop in A mixolydian. */
export function expandLoop(): ScoreEvent[] {
  const events: ScoreEvent[] = [];
  const tonic = midiToName(A4);
  const push = (part: Part, time: number, note: string, duration: number) =>
    events.push({ part, time, note, duration });

  for (let bar = 0; bar < LOOP_BARS; bar++) {
    const t0 = bar * BAR;
    const root = rootOfBar(bar);
    const arpRoot = ((root % 7) + 7) % 7;

    BASS_BAR.forEach((off, i) =>
      push('bass', t0 + i * 2, midiToName(degreeToMidi(root + off, A2)), 2),
    );
    ARP_MAIN.forEach((off, i) =>
      push('arp', t0 + 2 + i * 4, midiToName(degreeToMidi(arpRoot + off, A3)), 1),
    );
    ARP_DOUBLE.forEach((off, i) =>
      push('arpDouble', t0 + 3 + i * 4, midiToName(degreeToMidi(arpRoot + off, A3)), 1),
    );
    for (const beat of [0, 8]) push('kick', t0 + beat, tonic, 2);
    for (const beat of [4, 12]) push('snare', t0 + beat, tonic, 2);
    for (let s = 0; s < BAR; s++) push('hat', t0 + s, tonic, 1);

    let t = t0;
    for (const [degree, duration] of hookBar(Math.floor(bar / 4), bar % 4)) {
      if (degree !== null) push('lead', t, midiToName(degreeToMidi(degree, A4)), duration);
      t += duration;
    }
  }

  const order = (p: Part) => PARTS.indexOf(p);
  return events.sort((a, b) => a.time - b.time || order(a.part) - order(b.part));
}
