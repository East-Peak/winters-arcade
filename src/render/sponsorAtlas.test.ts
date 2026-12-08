import { describe, expect, it } from 'vitest';
import { rosterFor } from '../track/courses/sponsors';
import { COURSE_RECTS } from './courseAtlas.generated';
import {
  ATLAS_WIDTH,
  atlasLayout,
  BANNER_ASPECT,
  FACE_ASPECT,
  partnerAspect,
  rowUv,
  TILE_ASPECT,
  tileRect,
} from './sponsorAtlas';

const club = rosterFor('winters')!;
// The same names with no club look: what a course with no brand gets.
const plain = { presenter: club.presenter, sponsors: club.sponsors, partners: club.partners };

const rowOf = (layout: ReturnType<typeof atlasLayout>) => (key: string) =>
  layout.rows.find((r) => r.key === key)!;

describe('the sponsor atlas of a course with no club look', () => {
  const layout = atlasLayout(plain);
  const row = rowOf(layout);

  it('is one small texture with a strip for the presenter, each sponsor, the gantry board, the strips and two swatches', () => {
    expect(layout.rows.map((r) => r.key)).toEqual([
      'presenter',
      'sponsor0',
      'sponsor1',
      'sponsor2',
      'gantry',
      'byPresenter',
      'by0',
      'by1',
      'by2',
      'partner0',
      'partner1',
      'partner2',
      'partner3',
      'partner4',
      'partner5',
      'partner6',
      'partner7',
      'post',
      'back',
    ]);
    expect(layout.width).toBe(ATLAS_WIDTH);
    expect(layout.height).toBeLessThanOrEqual(1280);
    expect(layout.palette).toBeUndefined();
  });

  it('packs the rows with no gap and no overlap, partners two to a line', () => {
    const grid = Array.from({ length: layout.height }, () => new Uint8Array(layout.width));
    for (const r of layout.rows) {
      expect(r.x + r.width).toBeLessThanOrEqual(layout.width);
      for (let y = r.y; y < r.y + r.height; y++) {
        for (let x = r.x; x < r.x + r.width; x++) {
          expect(grid[y]![x]).toBe(0);
          grid[y]![x] = 1;
        }
      }
    }
    const last = row('back');
    expect(last.y + last.height).toBe(layout.height);
    expect(row('partner0').y).toBe(row('partner1').y);
    expect(row('partner0').x).toBe(0);
    expect(row('partner1').x).toBe(layout.width / 2);
    expect(row('partner2').y).toBeGreaterThan(row('partner1').y);
  });

  it('gives every strip the shape of the board that carries it', () => {
    expect(layout.width / row('presenter').height).toBe(FACE_ASPECT);
    expect(layout.width / row('sponsor1').height).toBe(FACE_ASPECT);
    expect(row('partner3').width / row('partner3').height).toBe(FACE_ASPECT);
    expect(layout.width / row('by1').height).toBe(BANNER_ASPECT);
    expect(layout.width / row('gantry').height).toBe(FACE_ASPECT);
    expect(partnerAspect(plain)).toBe(FACE_ASPECT);
  });

  it('reads the names as the roster spells them, the presenter in capitals', () => {
    expect(row('presenter').text).toBe('DOLCE VITA CYCLING');
    expect(row('gantry').text).toBe('DOLCE VITA CYCLING');
    expect(row('sponsor0').text).toBe('RacelineIQ');
    expect(row('sponsor1').text).toBe('One Wealth Advisors');
    expect(row('sponsor2').text).toBe('AchievePTC');
    expect(row('byPresenter').text).toBe('PRESENTED BY DOLCE VITA CYCLING');
    expect(row('by0').text).toBe('RacelineIQ');
    expect(row('by1').text).toBe('One Wealth Advisors');
    expect(row('partner0').text).toBe('Pink Puffin Bicycles');
    expect(row('partner4').text).toBe('Stromm Cycles');
    expect(row('partner7').text).toBe('Redwood Cycle House');
  });

  it('keeps the texture rectangles inside their own rows, so a strip never shows its neighbor', () => {
    for (const r of layout.rows) {
      const uv = rowUv(layout, r.key);
      expect(uv.v0).toBeLessThan(uv.v1);
      expect(uv.u0).toBeGreaterThan(r.x / layout.width);
      expect(uv.u1).toBeLessThan((r.x + r.width) / layout.width);
      expect(uv.v1).toBeLessThan(1 - r.y / layout.height + 1e-9);
      expect(uv.v0).toBeGreaterThan(1 - (r.y + r.height) / layout.height - 1e-9);
    }
  });

  it('gives a roster of a different size a different stack', () => {
    const small = atlasLayout({ presenter: 'Club', sponsors: ['One'], partners: [] });
    expect(small.rows.filter((r) => r.key.startsWith('sponsor'))).toHaveLength(1);
    expect(small.height).toBeLessThan(layout.height);
  });

  it('refuses a row it does not have', () => {
    expect(() => rowUv(layout, 'sponsor9')).toThrow(RangeError);
  });
});

describe('the sponsor atlas in the club look', () => {
  const layout = atlasLayout(club);
  const row = rowOf(layout);
  const hex = (css: string): number => parseInt(css.slice(1), 16);

  it('takes every color from the roster palette', () => {
    const palette = club.brand!.palette;
    expect(layout.palette).toEqual({
      deep: hex(palette.deep),
      forest: hex(palette.forest),
      green: hex(palette.green),
      cream: hex(palette.cream),
      pink: hex(palette.pink),
      lemon: hex(palette.lemon),
    });
    const allowed = new Set(Object.values(layout.palette!));
    for (const r of layout.rows) {
      expect(allowed.has(r.bg), `${r.key} ground`).toBe(true);
      expect(allowed.has(r.fg), `${r.key} ink`).toBe(true);
    }
    expect(layout.mark).toBe(club.brand!.mark);
  });

  it('has a presenter strip with the mark on deep green, thin strips for the boards and a tile for every name', () => {
    expect(row('presenter').style).toBe('presenter');
    expect(row('gantry').style).toBe('presenter');
    expect(row('presenterBar').style).toBe('presenter');
    expect(row('byPresenter').lead).toBe('PRESENTED BY');
    expect(row('byPresenter').text).toBe('DOLCE VITA CYCLING');
    expect(row('presenter').bg).toBe(layout.palette!.deep);
    expect(layout.width / row('presenterBar').height).toBe(BANNER_ASPECT);
    for (const [i, name] of club.sponsors.entries()) {
      for (const key of [`sponsor${i}`, `by${i}`, `sponsorTile${i}`]) {
        expect(row(key).style, key).toBe('tile');
        expect(row(key).text, key).toBe(name);
      }
    }
    for (const [i, name] of club.partners.entries()) {
      expect(row(`partner${i}`).style).toBe('tile');
      expect(row(`partner${i}`).text).toBe(name);
    }
  });

  it('names each logo from the roster, and RacelineIQ, with no file, is lettered', () => {
    expect(row('sponsor0').logo).toBeUndefined();
    expect(row('sponsor1').logo).toBe('one-wealth-advisors');
    expect(row('by2').logo).toBe('achieve-training-coaching');
    expect(row('partner7').logo).toBe('redwood-cycle-house');
    for (const r of layout.rows) {
      if (r.logo) expect(COURSE_RECTS[r.logo], r.logo).toBeDefined();
    }
    expect(COURSE_RECTS[club.brand!.mark]).toBeDefined();
  });

  it('makes a partner a tile four to one, and a tile sit four to one, centered, in its strip', () => {
    expect(partnerAspect(club)).toBe(TILE_ASPECT);
    expect(row('partner3').width / row('partner3').height).toBe(TILE_ASPECT);
    for (const key of ['sponsor1', 'by1', 'partner3', 'sponsorTile2']) {
      const r = row(key);
      const t = tileRect(r);
      expect(t.width / t.height).toBeCloseTo(TILE_ASPECT, 6);
      expect(t.x - r.x).toBeCloseTo(r.x + r.width - (t.x + t.width), 6);
      expect(t.y - r.y).toBeCloseTo(r.y + r.height - (t.y + t.height), 6);
      expect(t.height).toBeLessThan(r.height);
    }
  });

  it('packs without overlap in a texture no taller than 2048', () => {
    expect(layout.height).toBeLessThanOrEqual(2048);
    const grid = Array.from({ length: layout.height }, () => new Uint8Array(layout.width));
    for (const r of layout.rows) {
      expect(r.x + r.width).toBeLessThanOrEqual(layout.width);
      for (let y = r.y; y < r.y + r.height; y++) {
        for (let x = r.x; x < r.x + r.width; x++) {
          expect(grid[y]![x]).toBe(0);
          grid[y]![x] = 1;
        }
      }
    }
  });
});
