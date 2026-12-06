import { describe, expect, it, vi } from 'vitest';
import { createMusicChoice } from './musicChoice';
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
const audio = () => ({ setMusicOff: vi.fn<(off: boolean) => void>() });

describe('the music choice', () => {
  it('starts with the music on, and leaves the engine alone', () => {
    const a = audio();
    const choice = createMusicChoice(memory(), a);
    expect(choice.off()).toBe(false);
    expect(a.setMusicOff).not.toHaveBeenCalled();
  });

  it('toggles, tells the engine, and tells listeners until they let go', () => {
    const a = audio();
    const choice = createMusicChoice(memory(), a);
    const heard = vi.fn();
    const stop = choice.onChange(heard);
    choice.toggle();
    expect(choice.off()).toBe(true);
    expect(a.setMusicOff).toHaveBeenLastCalledWith(true);
    choice.toggle();
    expect(choice.off()).toBe(false);
    expect(a.setMusicOff).toHaveBeenLastCalledWith(false);
    expect(heard).toHaveBeenCalledTimes(2);
    stop();
    choice.toggle();
    expect(heard).toHaveBeenCalledTimes(2);
  });

  it('is remembered between visits, and handed to the engine on the next one', () => {
    const store = memory();
    createMusicChoice(store, audio()).toggle();
    const a = audio();
    const next = createMusicChoice(store, a);
    expect(next.off()).toBe(true);
    expect(a.setMusicOff).toHaveBeenCalledWith(true);
  });

  it('remembers turning it back on', () => {
    const store = memory();
    const first = createMusicChoice(store, audio());
    first.toggle();
    first.toggle();
    expect(createMusicChoice(store, audio()).off()).toBe(false);
  });

  it('ignores anything stored that is not a yes or a no', () => {
    expect(createMusicChoice(memory('"loud"'), audio()).off()).toBe(false);
    expect(createMusicChoice(memory('not json'), audio()).off()).toBe(false);
  });

  it('works without storage', () => {
    const choice = createMusicChoice(broken, audio());
    expect(choice.off()).toBe(false);
    choice.toggle();
    expect(choice.off()).toBe(true);
  });
});
