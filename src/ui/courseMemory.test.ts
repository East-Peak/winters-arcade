import { bestsKey } from '../game/field';
import { describe, expect, it } from 'vitest';
import { bestsSuffix, createBests, createCoursePick, createLapsPick } from './courseMemory';
import type { TallyStore } from './tally';

const memory = (initial: string | null = null): TallyStore & { value: string | null } => ({
  value: initial,
  read() {
    return this.value;
  },
  write(v) {
    this.value = v;
  },
});
const broken: TallyStore = {
  read() {
    throw new Error('storage is forbidden');
  },
  write() {
    throw new Error('storage is forbidden');
  },
};

describe('the remembered course', () => {
  it('is the fallback until one is picked, and the pick after', () => {
    const store = memory();
    const pick = createCoursePick(store, 'winters');
    expect(pick.get()).toBe('winters');
    pick.set('slice');
    expect(pick.get()).toBe('slice');
    expect(createCoursePick(store, 'winters').get()).toBe('slice');
  });

  it('ignores anything stored that is not a course', () => {
    expect(createCoursePick(memory('"nowhere"'), 'winters').get()).toBe('winters');
    expect(createCoursePick(memory('{"x":1}'), 'winters').get()).toBe('winters');
    expect(createCoursePick(memory('not json'), 'winters').get()).toBe('winters');
  });

  it('works without storage', () => {
    const pick = createCoursePick(broken, 'winters');
    expect(pick.get()).toBe('winters');
    pick.set('slice');
    expect(pick.get()).toBe('slice');
  });
});

describe('best times, one for each course', () => {
  it('keeps the fastest per course, and says when a time is a new best', () => {
    const store = memory();
    const bests = createBests(store);
    expect(bests.best('winters')).toBeNull();
    expect(bests.record('winters', 251.4)).toEqual({ best: 251.4, isNew: true });
    expect(bests.record('winters', 262)).toEqual({ best: 251.4, isNew: false });
    expect(bests.record('winters', 249.9)).toEqual({ best: 249.9, isNew: true });
    // The other course has its own.
    expect(bests.best('slice')).toBeNull();
    expect(bests.record('slice', 88.2)).toEqual({ best: 88.2, isNew: true });
    expect(bests.best('winters')).toBe(249.9);
    // And they last.
    const later = createBests(store);
    expect(later.best('winters')).toBe(249.9);
    expect(later.best('slice')).toBe(88.2);
  });

  it('ignores hostile stored data, and never throws without storage', () => {
    expect(createBests(memory('{"winters":"fast","slice":-3}')).best('winters')).toBeNull();
    expect(createBests(memory('{"winters":"fast","slice":-3}')).best('slice')).toBeNull();
    const bests = createBests(broken);
    expect(bests.record('slice', 90)).toEqual({ best: 90, isNew: true });
    expect(bests.best('slice')).toBe(90);
  });
});

describe('best times over more than one lap', () => {
  it('are kept apart from the one-lap best of the same course', () => {
    const store = memory();
    const bests = createBests(store);
    expect(bests.record('winters', 250)).toEqual({ best: 250, isNew: true });
    expect(bests.record('winters', 760, 3)).toEqual({ best: 760, isNew: true });
    expect(bests.record('winters', 505, 2)).toEqual({ best: 505, isNew: true });
    expect(bests.record('winters', 770, 3)).toEqual({ best: 760, isNew: false });
    expect(bests.best('winters')).toBe(250);
    const later = createBests(store);
    expect(later.best('winters')).toBe(250);
    expect(later.best('winters', 2)).toBe(505);
    expect(later.best('winters', 3)).toBe(760);
    expect(later.best('slice', 2)).toBeNull();
  });
});

describe('the remembered number of laps', () => {
  it('is one until another is picked, and the pick after', () => {
    const store = memory();
    const laps = createLapsPick(store);
    expect(laps.get()).toBe(1);
    laps.set(3);
    expect(createLapsPick(store).get()).toBe(3);
  });

  it('says whether a pick was ever made, so a course can have its own default until then', () => {
    const store = memory();
    const laps = createLapsPick(store);
    expect(laps.chosen()).toBe(false);
    laps.set(1);
    expect(laps.chosen()).toBe(true);
    expect(createLapsPick(store).chosen()).toBe(true);
    expect(createLapsPick(memory('"3"')).chosen()).toBe(false);
  });

  it('ignores anything stored that is not a small whole number, and works without storage', () => {
    for (const bad of ['"3"', '0', '2.5', '99', 'null', 'x']) {
      expect(createLapsPick(memory(bad)).get()).toBe(1);
    }
    const laps = createLapsPick(broken);
    laps.set(2);
    expect(laps.get()).toBe(2);
  });
});

describe('experimental best-time stores', () => {
  it.each([6, 12, 20, 40])(
    'preserves saved times and isolates gamble for a field of %s',
    (size) => {
      const stores = new Map<string, ReturnType<typeof memory>>();
      const open = (suffix: string) => {
        const key = bestsKey(size) + suffix;
        if (!stores.has(key)) stores.set(key, memory());
        return createBests(stores.get(key)!);
      };
      for (const [cooperation, leaderFree, oldSuffix] of [
        [false, false, ''],
        [false, true, '.leader-free'],
        [true, true, '.cooperation'],
      ] as const) {
        const saved = JSON.stringify({ winters: 300, 'winters@2': 601, slice: 90 });
        stores.set(bestsKey(size) + oldSuffix, memory(saved));
        const normal = bestsSuffix(cooperation, leaderFree);
        expect(normal).toBe(oldSuffix);
        expect(open(normal).best('winters')).toBe(300);
        expect(open(normal).best('winters', 2)).toBe(601);
        const gamble = bestsSuffix(cooperation, leaderFree, 'gamble');
        expect(gamble).toBe(oldSuffix + '.ref-gamble');
        expect(open(gamble).best('winters')).toBeNull();
        open(gamble).record('winters', 200);
        expect(open(gamble).best('winters')).toBe(200);
        expect(stores.get(bestsKey(size) + oldSuffix)!.value).toBe(saved);
      }
    },
  );
});
