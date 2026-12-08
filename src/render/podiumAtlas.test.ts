import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { COURSE_IDS } from '../track/courses';
import { rosterFor } from '../track/courses/sponsors';
import { ATLAS_RECTS, ATLAS_SIZE } from './podiumAtlas.generated';

const FILE = join(__dirname, '..', '..', 'public', 'brand', 'podium-atlas.webp');

describe('the podium atlas', () => {
  it('is one small file, no wider than 2048 px, and says so itself', () => {
    expect(statSync(FILE).size).toBeLessThan(250 * 1024);
    expect(ATLAS_SIZE.width).toBeLessThanOrEqual(2048);
    const head = readFileSync(FILE).subarray(0, 32);
    expect(head.toString('ascii', 0, 4)).toBe('RIFF');
    expect(head.toString('ascii', 8, 16)).toBe('WEBPVP8X');
    // The extended header holds the canvas size minus one, in three bytes each.
    expect(head.readUIntLE(24, 3) + 1).toBe(ATLAS_SIZE.width);
    expect(head.readUIntLE(27, 3) + 1).toBe(ATLAS_SIZE.height);
  });

  it('holds the artwork of every mark and logo a roster names', () => {
    for (const id of COURSE_IDS) {
      const roster = rosterFor(id);
      if (!roster) continue;
      if (roster.brand) expect(ATLAS_RECTS[roster.brand.mark], roster.brand.mark).toBeDefined();
      for (const key of Object.values(roster.logos ?? {})) {
        expect(ATLAS_RECTS[key], key).toBeDefined();
      }
    }
    expect(ATLAS_RECTS['wave']).toBeDefined();
  });

  it('keeps every piece inside the atlas and clear of every other', () => {
    const rects = Object.entries(ATLAS_RECTS);
    for (const [key, [x, y, w, h]] of rects) {
      expect(x + w, key).toBeLessThanOrEqual(ATLAS_SIZE.width);
      expect(y + h, key).toBeLessThanOrEqual(ATLAS_SIZE.height);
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
