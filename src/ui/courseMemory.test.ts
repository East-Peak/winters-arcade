import { describe, expect, it } from 'vitest';
import { createBests, createCoursePick } from './courseMemory';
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
