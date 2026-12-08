import { describe, expect, it, vi } from 'vitest';
import { COPY } from './copy';
import { createMusicPick } from './musicPick';
import { createOffChoice } from './offChoice';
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
    throw new Error('forbidden');
  },
  write() {
    throw new Error('forbidden');
  },
};
const make = (
  stores: { off?: TallyStore; tune?: TallyStore } = {},
  forced: 'a' | 'b' | 'c' | null = null,
) => {
  const setMusicOff = vi.fn<(off: boolean) => void>();
  const off = stores.off ?? memory();
  const tune = stores.tune ?? memory();
  const pick = createMusicPick(createOffChoice(off, setMusicOff), tune, forced);
  return { pick, setMusicOff, off, tune };
};
/** The labels the pause menu shows as the player cycles from a fresh start on a course with this tune. */
const cycleLabels = (pick: ReturnType<typeof make>['pick'], own: 'a' | 'b' | 'c', n: number) => {
  const out: string[] = [pick.label()];
  for (let i = 0; i < n; i++) {
    pick.cycle(own);
    out.push(pick.label());
  }
  return out;
};

describe('the music pick', () => {
  it('starts on the course’s own tune, and plays what the course says', () => {
    const { pick } = make();
    expect(pick.off()).toBe(false);
    expect(pick.label()).toBe(COPY.musicCourse);
    expect(pick.tuneFor('b')).toBe('b');
    expect(pick.tuneFor('a')).toBe('a');
  });

  it('cycles the course’s own tune, each other tune, then off, then round again', () => {
    expect(cycleLabels(make().pick, 'a', 4)).toEqual([
      COPY.musicCourse,
      COPY.musicTune.b,
      COPY.musicTune.c,
      COPY.musicOff,
      COPY.musicCourse,
    ]);
    expect(cycleLabels(make().pick, 'b', 4)).toEqual([
      COPY.musicCourse,
      COPY.musicTune.a,
      COPY.musicTune.c,
      COPY.musicOff,
      COPY.musicCourse,
    ]);
  });

  it('plays the tune picked on every course, until the course’s own is picked again', () => {
    const { pick } = make();
    pick.cycle('a');
    expect(pick.tuneFor('a')).toBe('b');
    expect(pick.tuneFor('b')).toBe('b');
    pick.cycle('a');
    pick.cycle('a');
    pick.cycle('a');
    expect(pick.off()).toBe(false);
    expect(pick.tuneFor('a')).toBe('a');
    expect(pick.tuneFor('b')).toBe('b');
  });

  it('turns the music off through the same switch as before, and back on at the course’s own', () => {
    const { pick, setMusicOff } = make();
    pick.cycle('a');
    pick.cycle('a');
    pick.cycle('a');
    expect(pick.off()).toBe(true);
    expect(setMusicOff).toHaveBeenLastCalledWith(true);
    pick.cycle('a');
    expect(pick.off()).toBe(false);
    expect(setMusicOff).toHaveBeenLastCalledWith(false);
    expect(pick.label()).toBe(COPY.musicCourse);
  });

  it('is remembered between visits: the tune, and off', () => {
    const stores = { off: memory(), tune: memory() };
    const first = make(stores);
    first.pick.cycle('a');
    const next = make(stores);
    expect(next.pick.tuneFor('b')).toBe('b');
    expect(next.pick.tuneFor('a')).toBe('b');
    expect(next.pick.label()).toBe(COPY.musicTune.b);
    next.pick.cycle('a');
    next.pick.cycle('a');
    const off = make(stores);
    expect(off.pick.off()).toBe(true);
    expect(off.setMusicOff).toHaveBeenCalledWith(true);
  });

  it('treats a remembered tune that is the course’s own as the course’s own when cycling', () => {
    const { pick } = make({ tune: memory('"b"') });
    expect(cycleLabels(pick, 'b', 1)).toEqual([COPY.musicTune.b, COPY.musicTune.a]);
  });

  it('lets ?tune= win over both, and still lets the player turn the music off', () => {
    const { pick } = make({ tune: memory('"c"') }, 'b');
    expect(pick.tuneFor('a')).toBe('b');
    expect(pick.tuneFor('b')).toBe('b');
    pick.cycle('a');
    expect(pick.off()).toBe(true);
  });

  it('ignores anything stored that is not a tune, and works without storage', () => {
    expect(make({ tune: memory('"loud"') }).pick.tuneFor('a')).toBe('a');
    expect(make({ tune: memory('nonsense') }).pick.tuneFor('b')).toBe('b');
    const { pick } = make({ tune: broken, off: broken });
    pick.cycle('a');
    expect(pick.tuneFor('a')).toBe('b');
  });

  it('tells listeners of every change until they let go', () => {
    const { pick } = make();
    const heard = vi.fn();
    const stop = pick.onChange(heard);
    pick.cycle('a');
    pick.cycle('a');
    expect(heard).toHaveBeenCalledTimes(2);
    stop();
    pick.cycle('a');
    expect(heard).toHaveBeenCalledTimes(2);
  });
});
