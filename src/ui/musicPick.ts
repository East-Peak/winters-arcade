import { TUNE_IDS, type TuneId } from '../audio/tune';
import { COPY } from './copy';
import type { OffChoice } from './offChoice';
import type { TallyStore } from './tally';

/**
 * The player's music choice, cycled from the pause menu: the course's own tune (the default),
 * then each other tune, then off. A tune picked is remembered and plays on every course until the
 * course's own is picked again; off is the existing on/off choice, kept as it always was.
 * `?tune=` (`forced`) wins over the course and the pick.
 */
export interface MusicPick {
  off(): boolean;
  /** The pause menu's words for the choice as it stands. */
  label(): string;
  /** The tune to play on a course whose own tune is `own`. */
  tuneFor(own: TuneId): TuneId;
  /** Step to the next choice, from the course whose own tune is `own`. */
  cycle(own: TuneId): void;
  /** Told whenever the choice changes; returns the unsubscribe. */
  onChange(listener: () => void): () => void;
}

const isTune = (value: unknown): value is TuneId =>
  typeof value === 'string' && (TUNE_IDS as readonly string[]).includes(value);

function readTune(store: TallyStore): TuneId | null {
  try {
    const raw = store.read();
    const value: unknown = raw === null ? null : JSON.parse(raw);
    return isTune(value) ? value : null;
  } catch {
    return null;
  }
}

export function createMusicPick(
  off: OffChoice,
  store: TallyStore,
  forced: TuneId | null = null,
): MusicPick {
  let tune = readTune(store);
  const listeners = new Set<() => void>();
  const remember = (): void => {
    try {
      store.write(JSON.stringify(tune));
    } catch {
      // Unwritable storage: kept in memory for this visit.
    }
  };
  const tell = (): void => {
    for (const listener of [...listeners]) listener();
  };
  // The off choice speaks to the engine itself; this only listens for a change made elsewhere.
  off.onChange(tell);
  return {
    off: off.off,
    label() {
      if (off.off()) return COPY.musicOff;
      return tune === null ? COPY.musicCourse : COPY.musicTune[tune];
    },
    tuneFor: (own) => forced ?? tune ?? own,
    cycle(own) {
      // The course's own, the others in order, off. A remembered tune that is the course's own is it.
      const steps: (TuneId | 'own' | 'off')[] = [
        'own',
        ...TUNE_IDS.filter((id) => id !== own),
        'off',
      ];
      const now = off.off() ? 'off' : tune === null || tune === own ? 'own' : tune;
      const next = steps[(steps.indexOf(now) + 1) % steps.length] as TuneId | 'own' | 'off';
      tune = next === 'own' || next === 'off' ? null : next;
      remember();
      // Turning it off or on again is the existing switch; it tells listeners itself.
      if (off.off() !== (next === 'off')) off.toggle();
      else tell();
    },
    onChange(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}
