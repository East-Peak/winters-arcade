import { describe, expect, it } from 'vitest';
import { internalHeights, parseResolution, parseRiderModel } from './look';

const q = (s: string) => new URLSearchParams(s);

describe('parseResolution', () => {
  it('is null without the parameter, so the default look is untouched', () => {
    expect(parseResolution(q(''), true)).toBeNull();
    expect(parseResolution(q('res='), true)).toBeNull();
    expect(parseResolution(q('res=abc'), true)).toBeNull();
  });
  it('reads a height and clamps it to 240..1080', () => {
    expect(parseResolution(q('res=540'), true)).toBe(540);
    expect(parseResolution(q('res=100'), true)).toBe(240);
    expect(parseResolution(q('res=4000'), true)).toBe(1080);
  });
  it('is a dev aid: ignored when not allowed', () => {
    expect(parseResolution(q('res=540'), false)).toBeNull();
  });
});

describe('internalHeights', () => {
  it('is 360 and 480 by default', () => {
    expect(internalHeights(null)).toEqual({ landscape: 360, portrait: 480 });
  });
  it('scales portrait by the same ratio', () => {
    expect(internalHeights(720)).toEqual({ landscape: 720, portrait: 960 });
    expect(internalHeights(540)).toEqual({ landscape: 540, portrait: 720 });
  });
});

describe('parseRiderModel', () => {
  it('is the default model unless ?riders=fine', () => {
    expect(parseRiderModel(q(''), true)).toBe('default');
    expect(parseRiderModel(q('riders=fine'), true)).toBe('fine');
    expect(parseRiderModel(q('riders=other'), true)).toBe('default');
    expect(parseRiderModel(q('riders=fine'), false)).toBe('default');
  });
});
