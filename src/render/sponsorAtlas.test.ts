import { describe, expect, it } from 'vitest';
import { rosterFor } from '../track/courses/sponsors';
import { ATLAS_WIDTH, atlasLayout, BANNER_ASPECT, FACE_ASPECT, rowUv } from './sponsorAtlas';

const roster = rosterFor('winters')!;
const layout = atlasLayout(roster);
const row = (key: string) => layout.rows.find((r) => r.key === key)!;

describe('the sponsor atlas', () => {
  it('is one small texture with a strip for the presenter, each sponsor, the banners and two swatches', () => {
    expect(layout.rows.map((r) => r.key)).toEqual([
      'presenter',
      'sponsor0',
      'sponsor1',
      'sponsor2',
      'band',
      'street',
      'streetSponsors',
      'byPresenter',
      'by0',
      'by1',
      'by2',
      'partner0',
      'partner1',
      'partner2',
      'partner3',
      'partner4',
      'post',
      'back',
    ]);
    expect(layout.width).toBe(ATLAS_WIDTH);
    expect(layout.height).toBeLessThanOrEqual(1280);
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
    expect(layout.width / row('street').height).toBe(BANNER_ASPECT);
    expect(layout.width / row('band').height).toBe(BANNER_ASPECT);
  });

  it('reads the names as the roster spells them, the presenter in capitals', () => {
    expect(row('presenter').text).toBe('DOLCE VITA CYCLING');
    expect(row('street').text).toBe('DOLCE VITA CYCLING');
    expect(row('sponsor0').text).toBe('RacelineIQ');
    expect(row('sponsor1').text).toBe('One Wealth Advisors');
    expect(row('sponsor2').text).toBe('AchievePTC');
    expect(row('byPresenter').text).toBe('PRESENTED BY DOLCE VITA CYCLING');
    expect(row('by0').text).toBe('PRESENTED BY RACELINEIQ');
    expect(row('partner0').text).toBe('Pink Puffin Bicycles');
    expect(row('partner4').text).toBe('Stromm Cycles');
    expect(row('streetSponsors').text).toBe('RacelineIQ · One Wealth Advisors · AchievePTC');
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
    expect(() => rowUv(layout, 'sponsor7')).toThrow(RangeError);
  });
});
