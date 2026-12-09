/**
 * One-shot sound effects as pure data. The backend only has to voice them.
 * Fanfares and the "ooh" follow the music's key; whistles and effects do not.
 */
import { degreeToMidi, midiToFreq } from './score';

export type AudioEventName =
  | 'grab'
  | 'bell'
  | 'attack'
  | 'closeCall'
  | 'bust'
  | 'released'
  | 'kom'
  | 'finish'
  | 'disqualified'
  | 'sittingIn'
  | 'uiTap'
  | 'uiConfirm'
  | 'uiNope'
  | 'uiOption'
  | 'uiBack'
  | 'uiRandom'
  | 'quack'
  | 'engine';

export type VoiceName =
  | 'whistle'
  | 'peep'
  | 'chirp'
  | 'glug'
  | 'brass'
  | 'pad'
  | 'click'
  | 'thump'
  | 'bell'
  | 'quack'
  | 'churn'
  | 'uiMoveVoice'
  | 'uiOptionVoice'
  | 'uiConfirmVoice'
  | 'uiBackVoice'
  | 'uiNopeVoice'
  | 'uiRandomVoice';

export interface OneShotNote {
  voice: VoiceName;
  /** Seconds after the trigger. */
  at: number;
  freq: number;
  duration: number;
  /** If set, the pitch glides from `freq` to here over the note. */
  glideTo?: number;
}

export interface OneShot {
  name: AudioEventName;
  notes: OneShotNote[];
  /** Seconds until the last note has finished. */
  duration: number;
}

const A4 = 69;

export const ONE_SHOT_NAMES: readonly AudioEventName[] = [
  'grab',
  'bell',
  'attack',
  'closeCall',
  'bust',
  'released',
  'kom',
  'finish',
  'disqualified',
  'sittingIn',
  'uiTap',
  'uiConfirm',
  'uiNope',
  'uiOption',
  'uiBack',
  'uiRandom',
  'quack',
  'engine',
];

/** A fixed-pitch effect note. */
const fx = (voice: VoiceName, at: number, freq: number, duration: number, glideTo?: number) =>
  glideTo === undefined ? { voice, at, freq, duration } : { voice, at, freq, duration, glideTo };

type Build = (key: number) => OneShotNote[];

/** A note on the A mixolydian scale (degree from A4), lifted by the current key. */
const keyed = (voice: VoiceName, at: number, degree: number, duration: number, key: number) =>
  fx(voice, at, midiToFreq(degreeToMidi(degree, A4) + key), duration);

const RUN = [0, 2, 4, 7];

const BUILDERS: Record<AudioEventName, Build> = {
  grab: () => [fx('chirp', 0, 600, 0.09, 1500), fx('glug', 0.1, 180, 0.09, 110)],
  // The surprise prime's bell: two rings of the same pitch, a hand bell on the road.
  bell: () => [fx('bell', 0, 1568, 0.45), fx('bell', 0.4, 1568, 0.45)],
  attack: () => [fx('thump', 0, 110, 0.12), fx('brass', 0, 220, 0.28, 1100)],
  closeCall: () => [fx('peep', 0, 3100, 0.12)],
  bust: () => [fx('whistle', 0, 2900, 0.2), fx('whistle', 0.27, 3300, 0.23)],
  released: () => [],
  kom: (key) => RUN.map((d, i) => keyed('brass', i * 0.11, d, i === 3 ? 0.3 : 0.1, key)),
  finish: (key) => [
    ...RUN.map((d, i) => keyed('brass', i * 0.12, d, 0.1, key)),
    keyed('brass', 0.48, 7, 0.1, key),
    keyed('brass', 0.6, 6, 0.1, key),
    ...[7, 9, 11, 0].map((d) => keyed('brass', 0.9, d, 0.9, key)),
  ],
  disqualified: () => [
    fx('brass', 0, 440, 0.3, 415),
    fx('brass', 0.32, 392, 0.3, 370),
    fx('brass', 0.64, 330, 0.7, 180),
  ],
  sittingIn: (key) => [keyed('pad', 0, 2, 0.16, key), keyed('pad', 0.14, 4, 0.22, key)],
  uiTap: () => [fx('uiMoveVoice', 0, 1800, 0.02)],
  uiConfirm: () => [fx('uiConfirmVoice', 0, 660, 0.07), fx('uiConfirmVoice', 0.07, 990, 0.1)],
  uiNope: () => [fx('uiNopeVoice', 0, 110, 0.09, 65)],
  uiOption: () => [fx('uiOptionVoice', 0, 660, 0.035)],
  uiBack: () => [fx('uiBackVoice', 0, 660, 0.08, 440)],
  uiRandom: () => [
    fx('uiRandomVoice', 0, 660, 0.045),
    fx('uiRandomVoice', 0.045, 880, 0.045),
    fx('uiRandomVoice', 0.09, 1320, 0.09),
  ],
  // The press at empty, version one: a nasal "qua-ack", two quick downward glides.
  quack: () => [fx('quack', 0, 560, 0.07, 400), fx('quack', 0.08, 470, 0.15, 230)],
  // Version two: an engine sputtering out of gas. Uneven pops (two and three together, then a
  // miss), each sagging lower, the last one wheezing away. Stuart, 2026-11-28: "more of a sputter".
  engine: () => [
    fx('churn', 0, 196, 0.045, 150),
    fx('churn', 0.08, 190, 0.045, 146),
    fx('churn', 0.16, 184, 0.05, 140),
    fx('churn', 0.34, 172, 0.045, 130),
    fx('churn', 0.42, 166, 0.05, 124),
    fx('churn', 0.63, 152, 0.05, 110),
    fx('churn', 0.7, 146, 0.045, 104),
    fx('churn', 0.96, 128, 0.3, 44),
  ],
};

export function ducksMusic(name: AudioEventName): boolean {
  return !name.startsWith('ui');
}

export function oneShot(name: AudioEventName, key: number): OneShot {
  const notes = BUILDERS[name](key);
  return { name, notes, duration: Math.max(0, ...notes.map((n) => n.at + n.duration)) };
}
