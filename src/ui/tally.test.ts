import { describe, expect, it } from 'vitest';
import { createTracker, parseTally, type TallyStore } from './tally';

const memory = (initial: string | null = null): TallyStore & { value: string | null } => ({
  value: initial,
  read() {
    return this.value;
  },
  write(v) {
    this.value = v;
  },
});

describe('parseTally', () => {
  it('returns zeros for missing, malformed or hostile data', () => {
    const zero = { start: 0, finish: 0, replay: 0, register: 0, bust: 0, disqualified: 0 };
    expect(parseTally(null)).toEqual(zero);
    expect(parseTally('not json')).toEqual(zero);
    expect(parseTally('[1,2]')).toEqual(zero);
    expect(parseTally('{"start":"7","finish":-1,"replay":null}')).toEqual(zero);
  });
  it('keeps valid counts and ignores unknown keys', () => {
    expect(parseTally('{"start":3,"finish":2.9,"hax":9}')).toMatchObject({ start: 3, finish: 2 });
  });
});

describe('createTracker', () => {
  it('counts events and persists them', () => {
    const store = memory();
    const tracker = createTracker(store);
    tracker.track('start');
    tracker.track('start');
    tracker.track('register');
    expect(tracker.tally).toMatchObject({ start: 2, register: 1, finish: 0 });
    expect(createTracker(store).tally).toMatchObject({ start: 2, register: 1 });
  });
  it('reports each event to the sink with the running tally', () => {
    const seen: string[] = [];
    const tracker = createTracker(memory(), (event, tally) =>
      seen.push(`${event}:${tally[event]}`),
    );
    tracker.track('replay');
    tracker.track('replay');
    expect(seen).toEqual(['replay:1', 'replay:2']);
  });
  it('keeps counting when storage throws on read and write', () => {
    const broken: TallyStore = {
      read() {
        throw new Error('denied');
      },
      write() {
        throw new Error('full');
      },
    };
    const tracker = createTracker(broken);
    expect(() => tracker.track('finish')).not.toThrow();
    expect(tracker.tally.finish).toBe(1);
  });
});
