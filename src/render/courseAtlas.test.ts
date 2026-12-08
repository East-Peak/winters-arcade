import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { COURSE_IDS } from '../track/courses';
import { rosterFor } from '../track/courses/sponsors';
import { COURSE_COLORS, COURSE_LOGOS, COURSE_RECTS, COURSE_SIZE } from './courseAtlas.generated';

// Beside the code that imports it, not in public/: both builds (and the single-file artifact) carry what is imported.
const FILE = join(__dirname, 'brand', 'course-atlas.webp');

describe('the course atlas', () => {
  it('is one small file, no wider than 2048 px, and says so itself', () => {
    expect(statSync(FILE).size).toBeLessThan(120 * 1024);
    expect(COURSE_SIZE.width).toBeLessThanOrEqual(2048);
    const head = readFileSync(FILE).subarray(0, 32);
    expect(head.toString('ascii', 0, 4)).toBe('RIFF');
    expect(head.toString('ascii', 8, 16)).toBe('WEBPVP8X');
    // The extended header holds the canvas size minus one, in three bytes each.
    expect(head.readUIntLE(24, 3) + 1).toBe(COURSE_SIZE.width);
    expect(head.readUIntLE(27, 3) + 1).toBe(COURSE_SIZE.height);
  });

  it('holds the artwork of every mark and logo a roster names', () => {
    for (const id of COURSE_IDS) {
      const roster = rosterFor(id);
      if (!roster) continue;
      if (roster.brand) expect(COURSE_RECTS[roster.brand.mark], roster.brand.mark).toBeDefined();
      for (const key of Object.values(roster.logos ?? {})) {
        expect(COURSE_RECTS[key], key).toBeDefined();
      }
    }
  });

  it('shapes every tile to its logo, between 1.6 and 4.5 to one, the logo filling it', () => {
    for (const [key, [, , w, h]] of Object.entries(COURSE_RECTS)) {
      if (key === 'mark') continue;
      expect(w / h, key).toBeGreaterThanOrEqual(1.6 - 0.01);
      expect(w / h, key).toBeLessThanOrEqual(4.5 + 0.01);
      const [shape, fill] = COURSE_LOGOS[key]!;
      // Cropped to its content: the logo fills 84% of the tile's height, or 92% of its width where that binds first.
      const wide = (fill * h * shape) / w;
      expect(fill >= 0.83 || wide >= 0.91, key).toBe(true);
    }
  });

  it('gives every roster name a palette whose ink reads on its ground, and RacelineIQ a placeholder', () => {
    const lin = (v: number): number =>
      v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4;
    const lum = (css: string): number => {
      const n = parseInt(css.slice(1), 16);
      return 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
    };
    for (const id of COURSE_IDS) {
      const roster = rosterFor(id);
      if (!roster) continue;
      for (const name of [...roster.sponsors, ...roster.partners]) {
        const key = roster.logos?.[name] ?? name.toLowerCase().replace(/[^a-z0-9]+/g, '');
        const [ground, ink, accent] = COURSE_COLORS[key] ?? [];
        expect(
          [ground, ink, accent].every((c) => /^#[0-9a-f]{6}$/.test(c ?? '')),
          name,
        ).toBe(true);
        const [hi, lo] = [Math.max(lum(ground!), lum(ink!)), Math.min(lum(ground!), lum(ink!))];
        expect((hi + 0.05) / (lo + 0.05), name).toBeGreaterThanOrEqual(4.5);
      }
    }
    expect(COURSE_COLORS['racelineiq']).toEqual(['#f5f0e6', '#1c1c1c', '#7a7a7a']);
  });

  it('keeps every piece inside the atlas and clear of every other', () => {
    const rects = Object.entries(COURSE_RECTS);
    for (const [key, [x, y, w, h]] of rects) {
      expect(x + w, key).toBeLessThanOrEqual(COURSE_SIZE.width);
      expect(y + h, key).toBeLessThanOrEqual(COURSE_SIZE.height);
    }
    for (const [a, [ax, ay, aw, ah]] of rects) {
      for (const [b, [bx, by, bw, bh]] of rects) {
        if (a >= b) continue;
        const apart = ax + aw <= bx || bx + bw <= ax || ay + ah <= by || by + bh <= ay;
        expect(apart, `${a} / ${b}`).toBe(true);
      }
    }
  });
});
