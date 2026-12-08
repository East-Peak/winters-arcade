import { describe, expect, it } from 'vitest';
import { rosterFor, type Roster } from '../track/courses/sponsors';
import {
  neutralPalette,
  podiumStyle,
  wallLayout,
  WALL,
  type WallItem,
  type WallView,
} from './podiumWall';
import { PALETTE } from './palette';

const WIDE: WallView = { shape: 'wide', top: 5.7, halfWidth: 3.7 };
const TALL: WallView = { shape: 'tall', top: 9.4, halfWidth: 3.85 };
const FULL = rosterFor('winters') as Roster;
const brand = FULL.brand as NonNullable<Roster['brand']>;
/** A club that has told us its colors and mark, and has no sponsors yet. */
const CLUB_ONLY: Roster = { presenter: 'Putah Creek Wheelers', sponsors: [], partners: [], brand };
/** Names only: no brand, no logos. */
const NAMES_ONLY: Roster = {
  presenter: 'Some Club',
  sponsors: ['Alpha'],
  partners: ['Beta', 'Gamma'],
};

const tiles = (items: readonly WallItem[]) => items.filter((i) => i.kind === 'tile');
const box = (i: WallItem) => ({
  l: i.x - i.w / 2,
  r: i.x + i.w / 2,
  b: i.y - i.h / 2,
  t: i.y + i.h / 2,
});

describe.each([
  ['wide', WIDE],
  ['tall', TALL],
])('the wall layout, %s', (_name, view) => {
  it('has no wall for a race with no roster: the plain backdrop stays', () => {
    expect(wallLayout(null, view)).toBeNull();
  });

  it('keeps a club with no sponsors finished: its mark, the race and the club, and no tiles', () => {
    const layout = wallLayout(CLUB_ONLY, view)!;
    expect(layout.items.filter((i) => i.kind === 'mark')).toHaveLength(1);
    expect(layout.items.find((i) => i.kind === 'event')?.text).toBe('Winters Road Race');
    expect(layout.items.find((i) => i.kind === 'tag')?.text).toBe(
      'Presented by Putah Creek Wheelers',
    );
    expect(tiles(layout.items)).toHaveLength(0);
  });

  it('letters the club alone when it has neither brand nor sponsors', () => {
    const layout = wallLayout({ presenter: 'Lone Club', sponsors: [], partners: [] }, view)!;
    expect(layout.items.filter((i) => i.kind === 'mark')).toHaveLength(0);
    expect(layout.items.map((i) => i.text)).toEqual(['Lone Club']);
  });

  it('shows every sponsor and partner of the roster at least once', () => {
    const shown = new Set(tiles(wallLayout(FULL, view)!.items).map((i) => i.text));
    for (const name of [...FULL.sponsors, ...FULL.partners])
      expect(shown.has(name), name).toBe(true);
  });

  it('draws a logo where the roster has a file, and a lettered tile where it has none', () => {
    const all = tiles(wallLayout(FULL, view)!.items);
    expect(all.find((i) => i.text === 'AchievePTC')?.logo).toBe('achieve-training-coaching');
    expect(all.find((i) => i.text === 'RacelineIQ')?.logo).toBeNull();
    const names = tiles(wallLayout(NAMES_ONLY, view)!.items);
    expect(names.map((i) => [i.text, i.logo])).toEqual(
      expect.arrayContaining([
        ['Alpha', null],
        ['Beta', null],
        ['Gamma', null],
      ]),
    );
  });

  it('makes every tile of a tier the same size, sponsors larger, and the logos not stretched', () => {
    const all = tiles(wallLayout(FULL, view)!.items);
    const size = (tier: string) => [
      ...new Set(
        all.filter((i) => i.tier === tier).map((i) => `${i.w.toFixed(3)}x${i.h.toFixed(3)}`),
      ),
    ];
    expect(size('sponsor')).toHaveLength(1);
    expect(size('partner')).toHaveLength(1);
    const s = all.find((i) => i.tier === 'sponsor') as WallItem;
    const p = all.find((i) => i.tier === 'partner') as WallItem;
    expect(s.h).toBeGreaterThan(p.h);
    // The tile is the shape of the atlas's tile (360 x 200), whatever its size.
    expect(s.w / s.h).toBeCloseTo(1.8, 2);
    expect(p.w / p.h).toBeCloseTo(1.8, 2);
  });

  it('spaces the tiles of a row evenly, with a gap between them', () => {
    const all = tiles(wallLayout(FULL, view)!.items);
    for (const tier of ['sponsor', 'partner']) {
      const rows = new Map<string, WallItem[]>();
      for (const t of all.filter((i) => i.tier === tier)) {
        rows.set(t.y.toFixed(3), [...(rows.get(t.y.toFixed(3)) ?? []), t]);
      }
      for (const row of rows.values()) {
        const xs = row.map((t) => t.x).sort((a, b) => a - b);
        const gaps = xs.slice(1).map((x, i) => x - (xs[i] as number));
        for (const g of gaps) {
          expect(g).toBeCloseTo(gaps[0] as number, 6);
          expect(g).toBeGreaterThan(row[0]!.w);
        }
      }
    }
  });

  it('keeps everything inside the wall and nothing on top of anything else', () => {
    const items = wallLayout(FULL, view)!.items;
    for (const item of items) {
      const b = box(item);
      expect(b.l, item.text).toBeGreaterThanOrEqual(-WALL.width / 2);
      expect(b.r, item.text).toBeLessThanOrEqual(WALL.width / 2);
      expect(b.b, item.text).toBeGreaterThanOrEqual(0);
      expect(b.t, item.text).toBeLessThanOrEqual(WALL.height);
    }
    items.forEach((a, i) =>
      items.slice(i + 1).forEach((c) => {
        const p = box(a);
        const q = box(c);
        const apart = p.r <= q.l || q.r <= p.l || p.t <= q.b || q.t <= p.b;
        expect(apart, `${a.kind} ${a.text} / ${c.kind} ${c.text}`).toBe(true);
      }),
    );
  });

  it('puts the header above the sponsors and the sponsors above the partners', () => {
    const items = wallLayout(FULL, view)!.items;
    const low = (pred: (i: WallItem) => boolean) =>
      Math.min(...items.filter(pred).map((i) => box(i).b));
    const high = (pred: (i: WallItem) => boolean) =>
      Math.max(...items.filter(pred).map((i) => box(i).t));
    const head = (i: WallItem) => i.kind !== 'tile';
    expect(low(head)).toBeGreaterThanOrEqual(high((i) => i.tier === 'sponsor'));
    expect(low((i) => i.tier === 'sponsor')).toBeGreaterThanOrEqual(
      high((i) => i.tier === 'partner'),
    );
  });

  it('keeps the header, and the middle of each of the three sponsors, in the part of the wall the screen always shows', () => {
    const items = wallLayout(FULL, view)!.items;
    const topOf = Math.max(...items.map((i) => box(i).t));
    expect(topOf).toBeLessThanOrEqual(view.top);
    const core = items.filter((i) => i.kind !== 'tile' || i.tier === 'sponsor');
    const first = new Map<string, WallItem>();
    for (const i of core) if (!first.has(i.text ?? '')) first.set(i.text ?? '', i);
    // A name is shown when the middle of its tile is: the logo sits in the middle of the tile.
    for (const i of first.values())
      expect(Math.abs(i.x), i.text).toBeLessThanOrEqual(view.halfWidth);
  });
});

describe('the wall layout on a tall screen', () => {
  it('keeps all eleven names inside the width of the screen', () => {
    const items = tiles(wallLayout(FULL, TALL)!.items);
    const seen = new Set<string>();
    for (const i of items) {
      if (box(i).l >= -TALL.halfWidth - 1e-9 && box(i).r <= TALL.halfWidth + 1e-9)
        seen.add(i.text ?? '');
    }
    expect([...seen].sort()).toEqual([...FULL.sponsors, ...FULL.partners].sort());
  });
});

describe('the look of the boxes and the carpet', () => {
  it('stays as it was for a race with no roster: red carpet, gold, silver and bronze', () => {
    const style = podiumStyle(null);
    expect(style.carpet).toBe(PALETTE.tentRed);
    expect(style.box[1]).toBe(0xffc81e);
    expect(style.box[2]).toBe(0xf1f4fa);
    expect(style.numeral).toBe('#1d1b22');
  });

  it('takes the club colors: green carpet and boxes, cream numerals, lemon on the winner only', () => {
    const style = podiumStyle(FULL);
    expect(style.carpet).toBe(0x036a3b);
    expect(style.box[1]).toBe(0x034424);
    expect(style.numeral).toBe('#f5f0e6');
    expect(style.lip[1]).toBe(0xfbdf12);
    expect(style.lip[2]).toBe(0xf5f0e6);
    expect(style.lip[3]).toBe(0xf5f0e6);
  });

  it('is neutral when the roster has no brand', () => {
    const style = podiumStyle(NAMES_ONLY);
    expect(style.carpet).toBe(Number.parseInt(neutralPalette.green.slice(1), 16));
  });
});
