import { expect, it } from 'vitest';
import { restorePicker, savePicker } from './session';
import { highlightedRace, reducePicker } from './picker';

const storage = () => {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => {
      data.set(k, v);
    },
  };
};
it('migrates the old course and lap choices, including Cantelow', () => {
  const s = restorePicker(storage(), 'slice', 3);
  expect(highlightedRace(s)?.id).toBe('winters-road-race');
  expect(reducePicker(s, { type: 'confirm' }).start).toEqual({
    courseId: 'slice',
    variant: 'cantelow',
    laps: 1,
  });
});
it('remembers unbuilt highlights and each playable selection, with explicit course links taking priority', () => {
  const store = storage();
  let s = restorePicker(store, 'winters', 3);
  s = reducePicker(s, { type: 'jump', id: 'berkeley-hills-road-race' }).state;
  expect(reducePicker(s, { type: 'confirm' }).start?.laps).toBe(2);
  s = reducePicker(s, { type: 'set-laps', laps: 1 }).state;
  s = reducePicker(s, { type: 'jump', id: 'tour-de-nez' }).state;
  savePicker(s, store);
  const restored = restorePicker(store, 'winters');
  expect(highlightedRace(restored)?.id).toBe('tour-de-nez');
  expect(restored.selections['berkeley-hills-road-race']?.laps).toBe(1);
  expect(restored.selections['winters-road-race']?.laps).toBe(3);
  expect(highlightedRace(restorePicker(store, 'berkeley', undefined, true))?.courseId).toBe(
    'berkeley',
  );
});
it('tolerates unavailable storage and invalid stored choices', () => {
  const store = {
    getItem: () => '{bad',
    setItem: () => {
      throw Error('blocked');
    },
  };
  const s = restorePicker(store, 'berkeley');
  expect(reducePicker(s, { type: 'confirm' }).start?.laps).toBe(2);
  expect(() => savePicker(s, store)).not.toThrow();
});

it('focuses training only for newcomers without an explicit course or remembered highlight', () => {
  const store = storage();
  expect(highlightedRace(restorePicker(store, 'winters', undefined, false, true))?.id).toBe(
    'early-birds',
  );
  expect(highlightedRace(restorePicker(store, 'berkeley', undefined, true, true))?.courseId).toBe(
    'berkeley',
  );
});
