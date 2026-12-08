import { describe, expect, it } from 'vitest';
import { rosterFor } from '../track/courses/sponsors';
import { COURSE_RECTS } from './courseAtlas.generated';
import {
  ATLAS_WIDTH,
  atlasLayout,
  BANNER_ASPECT,
  FACE_ASPECT,
  partnerAspect,
  lines,
  rowUv,
  sponsorColors,
  TILE_ASPECT,
} from './sponsorAtlas';
import { boardLook, faceOf, tileAspect, tilesIn } from './sponsorLook';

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

  it('takes the club colors from the roster palette, and each sponsor its own', () => {
    const palette = club.brand!.palette;
    expect(layout.palette).toEqual({
      deep: hex(palette.deep),
      forest: hex(palette.forest),
      green: hex(palette.green),
      cream: hex(palette.cream),
      pink: hex(palette.pink),
      lemon: hex(palette.lemon),
    });
    const clubs = new Set(Object.values(layout.palette!));
    for (const r of layout.rows) {
      if (r.style === 'name') {
        // A lettered name is in its own sponsor's colors, not the club's and not the game's.
        const own = sponsorColors(club, r.text);
        expect([r.bg, r.fg, r.accent], r.key).toEqual([own.bg, own.fg, own.accent]);
      } else {
        expect(clubs.has(r.bg), `${r.key} ground`).toBe(true);
        expect(clubs.has(r.fg), `${r.key} ink`).toBe(true);
      }
    }
    expect(layout.mark).toBe(club.brand!.mark);
  });

  it('has a presenter strip with the mark on deep green and a strip of every name for every kind of board that carries it', () => {
    expect(row('presenter').style).toBe('presenter');
    expect(row('gantry').style).toBe('presenter');
    expect(row('byPresenter').lead).toBe('PRESENTED BY');
    expect(row('byPresenter').text).toBe('DOLCE VITA CYCLING');
    expect(row('presenter').bg).toBe(layout.palette!.deep);
    expect(layout.width / row('byPresenter').height).toBe(BANNER_ASPECT);
    for (const [i, name] of club.sponsors.entries()) {
      for (const key of [`sponsor${i}`, `by${i}`, `sponsorTile${i}`])
        expect(row(key).text).toBe(name);
    }
    for (const [i, name] of club.partners.entries()) {
      expect(row(`partner${i}`).text).toBe(name);
      expect(row(`feed${i}`).text).toBe(name);
    }
  });

  it('shows a logo where it reads on that board and letters the name in its own colors where it does not', () => {
    const kinds = [
      ['barrier', 'sponsor', club.sponsors],
      ['arch', 'by', club.sponsors],
      ['van', 'sponsorTile', club.sponsors],
      ['roadside', 'partner', club.partners],
      ['feed', 'feed', club.partners],
    ] as const;
    for (const [type, prefix, names] of kinds)
      names.forEach((name, i) => {
        const r = row(`${prefix}${i}`);
        expect(r.style, `${type} ${name}`).toBe(
          boardLook(type, club, name) === 'logo' ? 'tile' : 'name',
        );
        // RacelineIQ has no file, so it is the one lettered everywhere.
        expect(r.style === 'name', `${type} ${name}`).toBe(name === 'RacelineIQ');
      });
  });

  it("sets a near-square logo once with the sponsor's name beside it, and repeats the wide ones", () => {
    // Achieve (1.24), Reserve (1.52) and Cassette Fit (1.33) are narrower than 2 to 1.
    for (const key of ['sponsor2', 'partner1', 'partner2', 'feed1', 'feed2']) {
      const r = row(key);
      expect(r.style, key).toBe('tile');
      expect(r.beside, key).toBe(true);
      // The name beside it is in the sponsor's own colors.
      expect(r.own, key).toEqual(sponsorColors(club, r.text));
    }
    // A wide logo, a roomy tile, the arch's single tile and the van's stay as they were.
    for (const key of ['sponsor1', 'partner0', 'partner5', 'feed5', 'by2', 'sponsorTile1']) {
      expect(row(key).beside, key).toBeUndefined();
    }
  });

  it('names each logo from the roster, and RacelineIQ, with no file, is lettered', () => {
    expect(row('sponsor0').logo).toBeUndefined();
    expect(row('sponsor0').style).toBe('name');
    expect(row('sponsor1').logo).toBe('one-wealth-advisors');
    expect(row('by2').logo).toBe('achieve-training-coaching');
    for (const r of layout.rows) {
      if (r.logo) expect(COURSE_RECTS[r.logo], r.logo).toBeDefined();
    }
    expect(COURSE_RECTS[club.brand!.mark]).toBeDefined();
  });

  it('shapes a tile to its logo and sets as many side by side as keep it whole at the board height', () => {
    expect(partnerAspect(club)).toBe(TILE_ASPECT);
    for (const name of [...club.sponsors, ...club.partners]) {
      expect(tileAspect(club, name)).toBeGreaterThanOrEqual(1.6);
      expect(tileAspect(club, name)).toBeLessThanOrEqual(4.5);
    }
    // A wide logo stands once on a barrier panel's half; a squarer one is repeated across it.
    const wide = tilesIn(faceOf('barrier', 4.5), 4.5);
    const square = tilesIn(faceOf('barrier', 1.6), 1.6);
    expect(wide.count).toBe(2);
    expect(square.count).toBeGreaterThanOrEqual(5);
    for (const t of [wide, square]) {
      expect(t.height).toBeLessThanOrEqual(faceOf('barrier', 1).height * (1 - 0.12) + 1e-9);
      // No large green fields: the tiles fill the face to its frame, across.
      expect(t.count * t.width + (t.count - 1) * t.gap + 2 * t.frame).toBeCloseTo(
        faceOf('barrier', 1).width,
        6,
      );
    }
    // The arch's own tile is exactly one.
    for (const name of club.sponsors) {
      expect(tilesIn(faceOf('arch', tileAspect(club, name)), tileAspect(club, name)).count).toBe(1);
    }
  });

  it('sets a name on two lines when that letters it larger, and one when there is one word', () => {
    expect(lines('Letrigo')).toEqual([['Letrigo']]);
    expect(lines('Cassette Fit Studio')).toEqual([
      ['Cassette Fit Studio'],
      ['Cassette', 'Fit Studio'],
    ]);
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
