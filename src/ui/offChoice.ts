import type { TallyStore } from './tally';

export interface OffChoice {
  /** Is it turned off? Remembered between visits. */
  off(): boolean;
  /** Turn it off or back on. */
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
 * A player's on/off choice, remembered in `store`. A remembered "off" is handed to `apply` at
 * once (the engine holds it until its sound has loaded; a remembered "on" is the default and is
 * never applied, so nothing starts before a gesture). Storage can be missing or forbidden: the
 * choice then lasts for this visit.
 */
export function createOffChoice(store: TallyStore, apply: (off: boolean) => void): OffChoice {
  let off = readOff(store);
  if (off) apply(true);
  const listeners = new Set<() => void>();
  return {
    off: () => off,
    toggle() {
      off = !off;
      apply(off);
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
