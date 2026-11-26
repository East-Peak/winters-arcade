import { describe, expect, it } from 'vitest';
import { catchWindow, contextAction, inFeedWindow } from './action';
import { newEffort } from './effort';

const feed = { handUpS: 500, halfLength: 25, minLateral: 1.8 };

describe('inFeedWindow', () => {
  it('is inclusive at +/-25 m and exactly d = 1.8', () => {
    expect(inFeedWindow({ s: 475, d: 1.8 }, feed)).toBe(true);
    expect(inFeedWindow({ s: 525, d: 1.8 }, feed)).toBe(true);
  });
  it('is false just outside the length or lateral bounds', () => {
    expect(inFeedWindow({ s: 474.99, d: 2 }, feed)).toBe(false);
    expect(inFeedWindow({ s: 525.01, d: 2 }, feed)).toBe(false);
    expect(inFeedWindow({ s: 500, d: 1.79 }, feed)).toBe(false);
  });
  it('falls back to tuning defaults (25 m, 1.8 m) when the feed omits them', () => {
    const bare = { handUpS: 500 };
    expect(inFeedWindow({ s: 525, d: 1.8 }, bare)).toBe(true);
    expect(inFeedWindow({ s: 525.01, d: 1.8 }, bare)).toBe(false);
    expect(inFeedWindow({ s: 500, d: 1.79 }, bare)).toBe(false);
  });
});

describe('catchWindow', () => {
  it('is the stretch and the lateral limit that inFeedWindow accepts', () => {
    const w = catchWindow(500);
    expect(w).toEqual({ from: 475, to: 525, lateral: 1.8 });
    expect(inFeedWindow({ s: w.from, d: w.lateral }, { handUpS: 500 })).toBe(true);
    expect(inFeedWindow({ s: w.to, d: w.lateral }, { handUpS: 500 })).toBe(true);
    expect(inFeedWindow({ s: w.from - 0.01, d: w.lateral }, { handUpS: 500 })).toBe(false);
  });
});

describe('contextAction', () => {
  const base = { effort: newEffort(), held: false };
  it('is always the boost: the feed zone does not change what the button means', () => {
    expect(contextAction(base)).toBe('attack');
  });
  it('none when no attack is possible', () => {
    expect(contextAction({ ...base, effort: newEffort(0) })).toBe('none');
  });
  it('none while held', () => {
    expect(contextAction({ ...base, held: true })).toBe('none');
  });
});
