import { describe, expect, it } from 'vitest';
import {
  internalHeights,
  parseCamera,
  parseFlyby,
  parseStyle,
  parseResolution,
  parseRiderModel,
} from './look';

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
    expect(parseRiderModel(q('riders=round'), true)).toBe('round');
    expect(parseRiderModel(q('riders=round'), false)).toBe('default');
    expect(parseRiderModel(q('riders=Round'), true)).toBe('default');
    expect(parseRiderModel(q('riders=other'), true)).toBe('default');
    expect(parseRiderModel(q('riders=fine'), false)).toBe('default');
  });
});

describe('parseCamera', () => {
  it('is null unless ?cam names a test camera and dev aids are on', () => {
    expect(parseCamera(q(''), true)).toBeNull();
    expect(parseCamera(q('cam=side'), true)).toBe('side');
    expect(parseCamera(q('cam=front'), true)).toBe('front');
    expect(parseCamera(q('cam=heli'), true)).toBe('heli');
    expect(parseCamera(q('cam=low'), true)).toBe('low');
    expect(parseCamera(q('cam=chase'), true)).toBeNull();
    expect(parseCamera(q('cam=side'), false)).toBeNull();
  });
});

describe('parseFlyby', () => {
  it('is on only when ?flyby is present', () => {
    expect(parseFlyby(q(''))).toBe(false);
    expect(parseFlyby(q('flyby'))).toBe(true);
    expect(parseFlyby(q('play&flyby=1'))).toBe(true);
  });
});

describe('parseStyle', () => {
  it('is 0 (life proportions) unless ?style= gives a number, clamped to 0..1', () => {
    expect(parseStyle(q(''), true)).toBe(0);
    expect(parseStyle(q('style=1'), true)).toBe(1);
    expect(parseStyle(q('style=0.6'), true)).toBeCloseTo(0.6);
    expect(parseStyle(q('style=3'), true)).toBe(1);
    expect(parseStyle(q('style=-1'), true)).toBe(0);
    expect(parseStyle(q('style=toy'), true)).toBe(0);
    expect(parseStyle(q('style='), true)).toBe(0);
  });
  it('is a dev aid (or the flyby): ignored when not allowed', () => {
    expect(parseStyle(q('style=1'), false)).toBe(0);
  });
});
