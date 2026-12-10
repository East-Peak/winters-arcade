import { expect, it } from 'vitest';
import { tutorialDiscovery } from './discovery';
import { parseProgress } from './progress';
const empty = parseProgress(null);
const storage = (values: Record<string, string>) => ({
  getItem: (key: string) => values[key] ?? null,
  key: (i: number) => Object.keys(values)[i] ?? null,
  length: Object.keys(values).length,
});
it('distinguishes training progress from race history across all best-time stores', () => {
  expect(tutorialDiscovery(empty, storage({}))).toEqual({ tutorialNew: true, trainingNew: true });
  for (const suffix of ['', '.field12', '.field20', '.field40.ref-gamble']) {
    expect(
      tutorialDiscovery(empty, storage({ ['winters-arcade.bests' + suffix]: '{"winters@3":120}' })),
    ).toEqual({ tutorialNew: true, trainingNew: false });
  }
  for (const progress of [
    { ...empty, completed: ['line'] },
    { ...empty, skipped: ['line'] },
    { ...empty, current: 'wind' },
    { ...empty, graduation: { place: 1, time: 120 } },
  ]) {
    expect(tutorialDiscovery(progress, storage({}))).toEqual({
      tutorialNew: false,
      trainingNew: false,
    });
  }
});
it('ignores corrupt or empty best stores and unrelated preferences; fails closed on unreadable history', () => {
  for (const value of ['{', '{}', 'null', '{"winters":-1}', '{"winters":"123"}']) {
    expect(tutorialDiscovery(empty, storage({ 'winters-arcade.bests': value })).trainingNew).toBe(
      true,
    );
  }
  expect(tutorialDiscovery(empty, storage({ sound: '1' })).trainingNew).toBe(true);
  expect(
    tutorialDiscovery(empty, {
      length: 1,
      key: () => {
        throw Error('denied');
      },
      getItem: () => null,
    }).trainingNew,
  ).toBe(false);
});
