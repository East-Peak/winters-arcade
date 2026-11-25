/** What the game asks of sound. The real engine lives in src/audio; this keeps the game runnable without it. */
export type SoundName =
  | 'grab'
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
  setSection(section: 'feed' | 'climb' | 'descent'): void;
  event(name: SoundName): void;
}

export const SILENT: AudioPort = {
  start: () => Promise.resolve(false),
  startMusic: () => undefined,
  stopMusic: () => undefined,
  setTerrain: () => undefined,
  setSection: () => undefined,
  event: () => undefined,
};
