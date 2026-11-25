/**
 * The four numbers the slice exists to learn: do people start, finish, replay and
 * click through to the real race? Counted locally for the private prototype; the
 * public build swaps the sink for real analytics without touching the game.
 */
export type TallyEvent = 'start' | 'finish' | 'replay' | 'register' | 'bust' | 'disqualified';

export type Tally = Readonly<Record<TallyEvent, number>>;

export interface TallyStore {
  read(): string | null;
  write(value: string): void;
}

const EVENTS: readonly TallyEvent[] = [
  'start',
  'finish',
  'replay',
  'register',
  'bust',
  'disqualified',
];

const empty = (): Tally => ({
  start: 0,
  finish: 0,
  replay: 0,
  register: 0,
  bust: 0,
  disqualified: 0,
});

/** Parses a stored tally, tolerating anything a browser might hand back. */
export function parseTally(raw: string | null): Tally {
  if (!raw) return empty();
  try {
    const data: unknown = JSON.parse(raw);
    if (typeof data !== 'object' || data === null) return empty();
    const record = data as Record<string, unknown>;
    const tally = { ...empty() };
    for (const key of EVENTS) {
      const value = record[key];
      if (typeof value === 'number' && Number.isFinite(value) && value >= 0)
        tally[key] = Math.floor(value);
    }
    return tally;
  } catch {
    return empty();
  }
}

export interface Tracker {
  track(event: TallyEvent): void;
  readonly tally: Tally;
}

/** Storage can be missing, full or forbidden (private windows, in-app browsers): never throw. */
export function createTracker(
  store: TallyStore,
  sink?: (event: TallyEvent, tally: Tally) => void,
): Tracker {
  let tally = empty();
  try {
    tally = parseTally(store.read());
  } catch {
    // Unreadable storage: start from zero.
  }
  return {
    track(event) {
      tally = { ...tally, [event]: tally[event] + 1 };
      try {
        store.write(JSON.stringify(tally));
      } catch {
        // Unwritable storage: keep counting in memory.
      }
      sink?.(event, tally);
    },
    get tally() {
      return tally;
    },
  };
}

export function browserStore(key: string): TallyStore {
  return {
    read: () => globalThis.localStorage.getItem(key),
    write: (value) => globalThis.localStorage.setItem(key, value),
  };
}
