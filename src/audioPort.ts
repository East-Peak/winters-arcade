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
  | 'uiTap';

export interface AudioPort {
  start(): Promise<boolean>;
  startMusic(): void;
  stopMusic(): void;
  setTerrain(grade: number): void;
  setHurry(on: boolean): void;
  /** Semitones to lift the music for the sector the rider is in (the course says how many). */
  setSection(lift: number): void;
  event(name: SoundName): void;
  setMuted(muted: boolean): void;
  /** The pause menu is up: hold the music, whatever the page's visibility does. */
  setPaused(paused: boolean): void;
  /** Is the music held back right now (the pause menu, or a hidden page)? */
  readonly silenced: boolean;
  readonly muted: boolean;
}

export const SILENT: AudioPort = {
  start: () => Promise.resolve(false),
  startMusic: () => undefined,
  stopMusic: () => undefined,
  setTerrain: () => undefined,
  setHurry: () => undefined,
  setSection: () => undefined,
  event: () => undefined,
  setMuted: () => undefined,
  setPaused: () => undefined,
  silenced: false,
  muted: true,
};
