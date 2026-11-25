import { describe, expect, it } from 'vitest';
import { contextAction, inFeedWindow } from './action';
import { newEffort } from './effort';

const feed = { handUpS: 500, halfLength: 14, minLateral: 1.2 };

describe('inFeedWindow', () => {
  it('is inclusive at +/-14 m and exactly d = 1.2', () => {
    expect(inFeedWindow({ s: 486, d: 1.2 }, feed)).toBe(true);
    expect(inFeedWindow({ s: 514, d: 1.2 }, feed)).toBe(true);
  });
  it('is false just outside the length or lateral bounds', () => {
    expect(inFeedWindow({ s: 485.99, d: 2 }, feed)).toBe(false);
    expect(inFeedWindow({ s: 514.01, d: 2 }, feed)).toBe(false);
    expect(inFeedWindow({ s: 500, d: 1.19 }, feed)).toBe(false);
  });
  it('falls back to tuning defaults (14 m, 1.2 m) when the feed omits them', () => {
    const bare = { handUpS: 500 };
    expect(inFeedWindow({ s: 514, d: 1.2 }, bare)).toBe(true);
    expect(inFeedWindow({ s: 514.01, d: 1.2 }, bare)).toBe(false);
    expect(inFeedWindow({ s: 500, d: 1.19 }, bare)).toBe(false);
  });
});

describe('contextAction', () => {
  const base = { inFeedWindow: false, bottleTaken: false, effort: newEffort(), held: false };
  it('grab beats attack inside the window', () => {
    expect(contextAction({ ...base, inFeedWindow: true })).toBe('grab');
  });
  it('attack once the bottle is taken (or outside the window)', () => {
    expect(contextAction({ ...base, inFeedWindow: true, bottleTaken: true })).toBe('attack');
    expect(contextAction(base)).toBe('attack');
  });
  it('none when no attack is possible', () => {
    expect(contextAction({ ...base, effort: newEffort(0) })).toBe('none');
  });
  it('none while held, even in the window', () => {
    expect(contextAction({ ...base, inFeedWindow: true, held: true })).toBe('none');
  });
});
