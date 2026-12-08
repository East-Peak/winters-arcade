import type { AudioPort } from '../audioPort';
import { createOffChoice, type OffChoice } from './offChoice';
import type { TallyStore } from './tally';

/** The music choice; the sound toggle is separate, and may be off at the same time. */
export type MusicChoice = OffChoice;

export function createMusicChoice(
  store: TallyStore,
  audio: Pick<AudioPort, 'setMusicOff'>,
): MusicChoice {
  return createOffChoice(store, (off) => audio.setMusicOff(off));
}
