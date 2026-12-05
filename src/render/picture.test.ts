import { describe, expect, it } from 'vitest';
import { parsePicture, pictureSize, PICTURES } from './picture';

const q = (s: string): URLSearchParams => new URLSearchParams(s);

describe('the picture experiment (?picture=a|b|c|d)', () => {
  it("is today's picture on a touch device unless asked: low lines, hard pixels, no edge smoothing", () => {
    expect(parsePicture(q(''), true)).toEqual({ id: 'a', high: false, smooth: false, aa: false });
    expect(parsePicture(q('picture=zzz'), true).id).toBe('a');
  });

  it("is the screen's own pixels with smoothed edges on a desktop unless asked", () => {
    expect(parsePicture(q(''), false)).toEqual({ id: 'd', high: true, smooth: true, aa: true });
    expect(parsePicture(q('picture=zzz'), false).id).toBe('d');
    expect(parsePicture(q('picture='), false).id).toBe('d');
  });

  it('lets an explicit ?picture= win on any device', () => {
    expect(parsePicture(q('picture=a'), false).id).toBe('a');
    expect(parsePicture(q('picture=C'), false).id).toBe('c');
    expect(parsePicture(q('picture=d'), true).id).toBe('d');
  });

  it('steps one thing at a time: smooth scaling, then high resolution, then edge smoothing', () => {
    expect(parsePicture(q('picture=b'), true)).toEqual({
      id: 'b',
      high: false,
      smooth: true,
      aa: false,
    });
    expect(parsePicture(q('picture=c'), true)).toEqual({
      id: 'c',
      high: true,
      smooth: true,
      aa: false,
    });
    expect(parsePicture(q('picture=D'), true)).toEqual({
      id: 'd',
      high: true,
      smooth: true,
      aa: true,
    });
    expect(PICTURES.map((p) => p.id)).toEqual(['a', 'b', 'c', 'd']);
  });
});

describe('how many pixels the high picture draws', () => {
  it("is the screen's own pixels on a desktop, up to 1080 lines", () => {
    expect(pictureSize(1440, 810, 2)).toEqual({ width: 1920, height: 1080 });
    expect(pictureSize(1280, 720, 1)).toEqual({ width: 1280, height: 720 });
  });

  it('keeps the shape of the window', () => {
    const { width, height } = pictureSize(1700, 900, 2);
    expect(width / height).toBeCloseTo(1700 / 900, 2);
    expect(height).toBeLessThanOrEqual(1080);
  });

  it('holds a phone to about three quarters of a million pixels, either way up', () => {
    for (const [w, h] of [
      [390, 844],
      [844, 390],
    ] as const) {
      const size = pictureSize(w, h, 3);
      expect(size.width * size.height).toBeLessThanOrEqual(750_000);
      expect(size.width * size.height).toBeGreaterThan(500_000);
      expect(size.width / size.height).toBeCloseTo(w / h, 1);
    }
  });

  it('never draws more than about two million pixels', () => {
    const size = pictureSize(2560, 1080, 2);
    expect(size.width * size.height).toBeLessThanOrEqual(2_100_000);
  });
});
