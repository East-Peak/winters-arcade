import { describe, expect, it } from 'vitest';
import { parsePhonePixels, parsePicture, pictureSize, PICTURES } from './picture';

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

  it('holds a phone to about a million and a half pixels, either way up', () => {
    for (const [w, h] of [
      [390, 844],
      [844, 390],
    ] as const) {
      const size = pictureSize(w, h, 3);
      expect(size.width * size.height).toBeLessThanOrEqual(1_500_000);
      expect(size.width * size.height).toBeGreaterThan(1_300_000);
      expect(size.width / size.height).toBeCloseTo(w / h, 1);
    }
  });

  it('draws a phone at the ceiling it is handed', () => {
    const size = pictureSize(844, 390, 3, 750_000);
    expect(size.width * size.height).toBeLessThanOrEqual(750_000);
    expect(size.width * size.height).toBeGreaterThan(700_000);
  });

  it('leaves a desktop alone whatever the phone ceiling', () => {
    expect(pictureSize(1440, 810, 2, 750_000)).toEqual({ width: 1920, height: 1080 });
  });

  it('never draws more than about two million pixels', () => {
    const size = pictureSize(2560, 1080, 2);
    expect(size.width * size.height).toBeLessThanOrEqual(2_100_000);
  });
});

describe("the phone's pixel ceiling (?pixels=, in thousands)", () => {
  const ask = (query: string): number => parsePhonePixels(new URLSearchParams(query));

  it('is a million and a half unless asked', () => {
    expect(ask('')).toBe(1_500_000);
    expect(ask('pixels=lots')).toBe(1_500_000);
    expect(ask('pixels=')).toBe(1_500_000);
  });

  it('reads the number as thousands of pixels', () => {
    expect(ask('pixels=750')).toBe(750_000);
    expect(ask('pixels=1000')).toBe(1_000_000);
    expect(ask('pixels=2000')).toBe(2_000_000);
  });

  it("stays between the old ceiling's half and the desktop's ceiling", () => {
    expect(ask('pixels=5')).toBe(375_000);
    expect(ask('pixels=-900')).toBe(375_000);
    expect(ask('pixels=99999')).toBe(2_100_000);
  });
});
