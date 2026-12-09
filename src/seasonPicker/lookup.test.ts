import { expect, it } from 'vitest';
import { calendar } from './calendar';
import { drawingEntry } from './lookup';
import index from '../../courses-src/rings.index.json';
it('joins ringId rather than courseId and shares the global height maximum', () => {
  for (let i = 0; i < calendar.length; i++) {
    const entry = drawingEntry(i)!;
    expect(entry.race).toBe(calendar[i]);
    expect(entry.zTopM).toBe(index.maxHeightM);
    expect(entry.ring === null).toBe(entry.race.ringId === null);
  }
  const i = calendar.findIndex((r) => r.courseId === 'berkeley');
  const rules = {
    alwaysOpen: [],
    rules: [
      { raceId: calendar[i]!.id, requires: { raceId: 'qualifier', requirement: 'win' as const } },
    ],
  };
  expect(drawingEntry(i, {}, rules)?.status).toBe('locked');
  expect(drawingEntry(i, { qualifier: 'win' }, rules)?.status).toBe('playable');
  expect(drawingEntry(calendar.findIndex((r) => r.courseId === null))?.status).toBe('coming');
});
it.each([-1, 999, 0.5, NaN])('has no entry for index %s', (i) =>
  expect(drawingEntry(i)).toBeUndefined(),
);
