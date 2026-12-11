import type { TallyStore } from '../ui/tally';
import { LESSONS } from './director';
export interface Progress {
  readonly version: 1;
  readonly current: string;
  readonly completed: readonly string[];
  readonly skipped: readonly string[];
  readonly graduation?: { readonly place: number; readonly time: number };
}
const known = (id: unknown): id is string =>
  typeof id === 'string' && LESSONS.some((l) => l.id === id);
const empty = (): Progress => ({ version: 1, current: 'line', completed: [], skipped: [] });
export function parseProgress(raw: string | null): Progress {
  try {
    const data: unknown = JSON.parse(raw ?? 'null');
    if (!data || typeof data !== 'object' || !('version' in data) || data.version !== 1)
      return empty();
    const value = data as Record<string, unknown>;
    const ids = (list: unknown) => (Array.isArray(list) ? [...new Set(list.filter(known))] : []);
    const completed = ids(value.completed);
    const result = value.graduation as Progress['graduation'];
    const graduation =
      result &&
      Number.isInteger(result.place) &&
      result.place >= 1 &&
      result.place <= 12 &&
      typeof result.time === 'number' &&
      Number.isFinite(result.time) &&
      result.time > 0
        ? { place: result.place, time: result.time }
        : undefined;
    return {
      version: 1,
      current: known(value.current) ? value.current : 'line',
      completed,
      ...(graduation && { graduation }),
      skipped: ids(value.skipped).filter((id) => !completed.includes(id)),
    };
  } catch {
    return empty();
  }
}
export function createProgress(store: TallyStore) {
  let progress = empty();
  try {
    progress = parseProgress(store.read());
  } catch {
    /* Device storage is optional. */
  }
  return {
    get: () => progress,
    save(value: Omit<Progress, 'version'>) {
      progress = parseProgress(JSON.stringify({ ...value, version: 1 }));
      try {
        store.write(JSON.stringify(progress));
      } catch {
        /* Keep this session's progress. */
      }
    },
  };
}
export function tutorialEntry(params: URLSearchParams, progress: Progress): string | null {
  if (!params.has('tutorial')) return null;
  const requested = params.get('tutorial');
  const id = requested === 'effort' ? 'wind' : requested === 'steer' ? 'line' : requested;
  return id === '' ? progress.current : known(id) ? id : 'line';
}

/** Keep reloads on the active lesson, including when device storage is unavailable. */
export function tutorialResumeSearch(params: URLSearchParams, current: string): string {
  const next = new URLSearchParams(params);
  next.set('tutorial', current);
  return `?${next}`;
}
