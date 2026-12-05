import { describe, expect, it } from 'vitest';
import { parsePicture, pictureSize, PICTURES } from './picture';

const q = (s: string): URLSearchParams => new URLSearchParams(s);

describe('the picture experiment (?picture=a|b|c|d)', () => {
  it("is the screen's own pixels with smoothed edges unless asked, on any device", () => {
    expect(parsePicture(q(''))).toEqual({ id: 'd', high: true, smooth: true, aa: true });
    expect(parsePicture(q('picture=zzz')).id).toBe('d');
    expect(parsePicture(q('picture=')).id).toBe('d');
  });

  it('lets an explicit ?picture= win, in any case', () => {
    expect(parsePicture(q('picture=a'))).toEqual({
      id: 'a',
      high: false,
      smooth: false,
      aa: false,
    });
    expect(parsePicture(q('picture=C')).id).toBe('c');
  });

  it('steps one thing at a time: smooth scaling, then high resolution, then edge smoothing', () => {
    expect(parsePicture(q('picture=b'))).toEqual({
      id: 'b',
      high: false,
      smooth: true,
      aa: false,
    });
    expect(parsePicture(q('picture=c'))).toEqual({
      id: 'c',
      high: true,
      smooth: true,
      aa: false,
    });
    expect(parsePicture(q('picture=D'))).toEqual({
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
