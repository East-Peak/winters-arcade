import type { AudioPort } from '../audioPort';
import type { TallyStore } from './tally';

export interface MusicChoice {
  /** Is the music turned off? Remembered between visits. */
  off(): boolean;
  /** Turn it off or back on; the sound toggle is separate, and may be off at the same time. */
  toggle(): void;
  /** Told whenever the choice changes; returns the unsubscribe. */
  onChange(listener: () => void): () => void;
}

function readOff(store: TallyStore): boolean {
  try {
    const raw = store.read();
    return raw !== null && JSON.parse(raw) === true;
  } catch {
    return false;
  }
}

/**
 * The player's music choice. A remembered "off" is handed to the engine at once (the engine
 * holds it until its sound has loaded). Storage can be missing or forbidden: the choice then
 * lasts for this visit.
 */
export function createMusicChoice(
  store: TallyStore,
  audio: Pick<AudioPort, 'setMusicOff'>,
): MusicChoice {
  let off = readOff(store);
  if (off) audio.setMusicOff(true);
  const listeners = new Set<() => void>();
  return {
    off: () => off,
    toggle() {
      off = !off;
      audio.setMusicOff(off);
      try {
        store.write(JSON.stringify(off));
      } catch {
        // Unwritable storage: kept in memory for this visit.
      }
      for (const listener of [...listeners]) listener();
    },
    onChange(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}
