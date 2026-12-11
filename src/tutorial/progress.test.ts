import { expect, it, vi } from 'vitest';
import { createProgress, parseProgress, tutorialEntry } from './progress';
it.each([null, '{', 'null', '[]', '{"version":2}', '{"version":1,"completed":12}'])(
  'tolerates invalid saves: %s',
  (raw) => {
    expect(parseProgress(raw).completed).toEqual([]);
  },
);
it('validates IDs, deduplicates, and keeps skips separate from completions', () => {
  expect(
    parseProgress(
      JSON.stringify({
        version: 1,
        current: 'draft',
        completed: ['line', 'line', 'fake'],
        skipped: ['draft'],
      }),
    ),
  ).toEqual({ version: 1, current: 'draft', completed: ['line'], skipped: ['draft'] });
});
it('saves the current lesson and survives denied storage', () => {
  const write = vi.fn();
  const p = createProgress({ read: () => null, write });
  p.save({ current: 'wind', completed: ['line'], skipped: ['draft'] });
  expect(JSON.parse(write.mock.calls[0]![0])).toEqual(p.get());
  const denied = createProgress({
    read: () => {
      throw Error();
    },
    write: () => {
      throw Error();
    },
  });
  expect(() => denied.save({ current: 'draft', completed: ['line'], skipped: [] })).not.toThrow();
  expect(denied.get().current).toBe('draft');
});
it('URL jumps are validated and empty tutorial resumes device progress', () => {
  const progress = parseProgress(
    '{"version":1,"current":"wind","completed":["line"],"skipped":[]}',
  );
  expect(tutorialEntry(new URLSearchParams(), progress)).toBeNull();
  expect(tutorialEntry(new URLSearchParams('tutorial'), progress)).toBe('wind');
  expect(tutorialEntry(new URLSearchParams('tutorial=draft'), progress)).toBe('draft');
  expect(tutorialEntry(new URLSearchParams('tutorial=bogus'), progress)).toBe('line');
});
it.each([
  ['effort', 'wind'],
  ['steer', 'line'],
  ['wind', 'wind'],
  ['center-line', 'center-line'],
])('opens named lesson %s', (id, expected) => {
  expect(tutorialEntry(new URLSearchParams(`tutorial=${id}`), parseProgress(null))).toBe(expected);
});

it('updates a named tutorial URL to the current lesson without losing other parameters', async () => {
  const { tutorialResumeSearch } = await import('./progress');
  const search = tutorialResumeSearch(new URLSearchParams('tutorial=line&seed=7'), 'draft');
  expect(tutorialEntry(new URLSearchParams(search), parseProgress(null))).toBe('draft');
  expect(new URLSearchParams(search).get('seed')).toBe('7');
});
