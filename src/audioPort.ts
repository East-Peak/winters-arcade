import type { TuneId } from './audio/tune';

/** What the game asks of sound: the narrow face of the engine in src/audio, and a silent stand-in. */
export type SoundName =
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
  /** The press at empty: a duck's quack. */
  | 'quack'
  /** The press at empty: an engine that will not turn over. */
  | 'engine';

export interface AudioPort {
  start(): Promise<boolean>;
  /** Title attenuation/fades on a separate music bus; omitted by silent adapters. */
  setMusicLevel?(db: number, seconds: number): void;
  readonly musicState?: 'stopped' | 'playing' | 'cut';
  startMusic(): void;
  stopMusic(): void;
  setTerrain(grade: number): void;
  setHurry(on: boolean): void;
  /** Semitones to lift the music for the sector the rider is in (the course says how many). */
  setSection(lift: number): void;
  event(name: SoundName): void;
  /**
   * One heartbeat (a soft double thump) `delay` seconds from now on the audio clock, `loudness`
   * 0..1, for a heart beating once per `period` seconds. Its own quiet channel: it never ducks
   * the music. Dropped while muted or held; never queued.
   */
  heartbeat(delay: number, loudness: number, period: number): void;
  /** Cancel every heartbeat and empty-press cue still booked (pause, hidden tab, the ref's hold, the finish, Restart). */
  hush(): void;
  setMuted(muted: boolean): void;
  /** The tune the next race plays; the music already playing is left as it is. */
  setTune(tune: TuneId): void;
  /** The player turns the music off or back on; every other sound keeps playing. */
  setMusicOff(off: boolean): void;
  /** The pause menu is up: hold the music, whatever the page's visibility does. */
  setPaused(paused: boolean): void;
  /** Is the music held back right now (the pause menu, or a hidden page)? */
  readonly silenced: boolean;
  readonly muted: boolean;
  readonly musicOff: boolean;
}

export const SILENT: AudioPort = {
  start: () => Promise.resolve(false),
  startMusic: () => undefined,
  stopMusic: () => undefined,
  setTerrain: () => undefined,
  setHurry: () => undefined,
  setSection: () => undefined,
  event: () => undefined,
  heartbeat: () => undefined,
  hush: () => undefined,
  setMuted: () => undefined,
  setTune: () => undefined,
  setMusicOff: () => undefined,
  setPaused: () => undefined,
  silenced: false,
  muted: true,
  musicOff: true,
};
