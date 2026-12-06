import { describe, expect, it, vi } from 'vitest';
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
    throw new Error('storage is forbidden');
  },
  write() {
    throw new Error('storage is forbidden');
  },
};

describe('a remembered on/off choice', () => {
  it('starts on, and leaves the engine alone', () => {
    const apply = vi.fn();
    expect(createOffChoice(memory(), apply).off()).toBe(false);
    expect(apply).not.toHaveBeenCalled();
  });

  it('toggles, tells the engine, and tells listeners until they let go', () => {
    const apply = vi.fn();
    const choice = createOffChoice(memory(), apply);
    const heard = vi.fn();
    const stop = choice.onChange(heard);
    choice.toggle();
    expect(choice.off()).toBe(true);
    expect(apply).toHaveBeenLastCalledWith(true);
    choice.toggle();
    expect(apply).toHaveBeenLastCalledWith(false);
    expect(heard).toHaveBeenCalledTimes(2);
    stop();
    choice.toggle();
    expect(heard).toHaveBeenCalledTimes(2);
  });

  it('is remembered between visits, and applied on the next one', () => {
    const store = memory();
    createOffChoice(store, vi.fn()).toggle();
    const apply = vi.fn();
    expect(createOffChoice(store, apply).off()).toBe(true);
    expect(apply).toHaveBeenCalledWith(true);
  });

  it('remembers turning it back on, and ignores anything stored that is not a yes or a no', () => {
    const store = memory();
    const first = createOffChoice(store, vi.fn());
    first.toggle();
    first.toggle();
    expect(createOffChoice(store, vi.fn()).off()).toBe(false);
    expect(createOffChoice(memory('"loud"'), vi.fn()).off()).toBe(false);
    expect(createOffChoice(memory('not json'), vi.fn()).off()).toBe(false);
  });

  it('works without storage', () => {
    const choice = createOffChoice(broken, vi.fn());
    choice.toggle();
    expect(choice.off()).toBe(true);
  });
});
