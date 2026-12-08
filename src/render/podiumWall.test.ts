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

const WIDE: WallView = { shape: 'wide', top: 6.3, floor: 5.2, halfWidth: 3.3 };
const TALL: WallView = { shape: 'tall', top: 6.6, floor: 5.2, halfWidth: 3.05 };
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

  it("names Berkeley's race over the club that puts it on: no mark, no tiles", () => {
    const layout = wallLayout(rosterFor('berkeley'), view)!;
    expect(layout.items.map((i) => [i.kind, i.text])).toEqual([
      ['event', 'Berkeley Hills Road Race'],
      ['tag', 'Presented by Berkeley Bicycle Club'],
    ]);
    expect(tiles(layout.items)).toHaveLength(0);
  });

  it.each([
    ['a lone club', { presenter: 'Lone Club', sponsors: [], partners: [] }],
    ['Berkeley', rosterFor('berkeley')!],
    ['a club with a brand', CLUB_ONLY],
  ])('keeps the header of %s on the part of the wall the screen shows', (_who, roster) => {
    const items = wallLayout(roster, view)!.items;
    expect(Math.min(...items.map((i) => box(i).b))).toBeGreaterThanOrEqual(view.floor - 1e-9);
    expect(Math.max(...items.map((i) => box(i).t))).toBeLessThanOrEqual(view.top + 1e-9);
    const [first, second] = items;
    if (first && second && first.kind === 'event' && second.kind === 'tag') {
      expect(box(second).t).toBeLessThanOrEqual(box(first).b);
    }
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

  it('repeats: every sponsor and partner appears at least twice, and no name twice in a row', () => {
    const all = tiles(wallLayout(FULL, view)!.items);
    const count = new Map<string, number>();
    for (const t of all) count.set(t.text ?? '', (count.get(t.text ?? '') ?? 0) + 1);
    for (const name of [...FULL.sponsors, ...FULL.partners]) {
      expect(count.get(name) ?? 0, name).toBeGreaterThanOrEqual(2);
    }
    // Neither beside nor above the same name.
    const rows = [...new Set(all.map((t) => t.y.toFixed(3)))].sort().reverse();
    rows.forEach((y, r) => {
      const row = all.filter((t) => t.y.toFixed(3) === y).sort((p, q) => p.x - q.x);
      row.slice(1).forEach((t, i) => expect(t.text).not.toBe(row[i]!.text));
      const below = all.filter((t) => t.y.toFixed(3) === rows[r + 1]);
      for (const t of row) {
        const under = below.find((u) => Math.abs(u.x - t.x) < t.w / 2);
        if (under) expect(under.text).not.toBe(t.text);
      }
    });
  });

  it('keeps every tile one size and the shape of its logo tile, so no logo is stretched', () => {
    const all = tiles(wallLayout(FULL, view)!.items);
    expect(new Set(all.map((t) => `${t.w.toFixed(3)}x${t.h.toFixed(3)}`)).size).toBe(1);
    expect(all[0]!.w / all[0]!.h).toBeCloseTo(1.8, 2);
  });

  it('staggers the rows: a row of tiles is shifted half a tile against the one above', () => {
    const all = tiles(wallLayout(FULL, view)!.items);
    const rows = [...new Set(all.map((t) => t.y.toFixed(3)))].sort().reverse();
    const xs = (y: string) => all.filter((t) => t.y.toFixed(3) === y).map((t) => t.x);
    rows.slice(1).forEach((y, i) => {
      const above = xs(rows[i] as string);
      const here = xs(y);
      expect(here.length).not.toBe(above.length);
      for (const x of here) expect(above.every((a) => Math.abs(a - x) > 0.1)).toBe(true);
    });
  });

  it('spaces the tiles of a row evenly, with a gap between them', () => {
    const all = tiles(wallLayout(FULL, view)!.items);
    const rows = new Map<string, WallItem[]>();
    for (const t of all) rows.set(t.y.toFixed(3), [...(rows.get(t.y.toFixed(3)) ?? []), t]);
    for (const row of rows.values()) {
      const xs = row.map((t) => t.x).sort((a, b) => a - b);
      const gaps = xs.slice(1).map((x, i) => x - (xs[i] as number));
      for (const g of gaps) {
        expect(g).toBeCloseTo(gaps[0] as number, 6);
        expect(g).toBeGreaterThan(row[0]!.w);
      }
    }
  });

  it('keeps every tile whole: inside the wall, and inside what the screen shows of it', () => {
    for (const t of tiles(wallLayout(FULL, view)!.items)) {
      expect(box(t).l, t.text).toBeGreaterThanOrEqual(-view.halfWidth);
      expect(box(t).r, t.text).toBeLessThanOrEqual(view.halfWidth);
      expect(box(t).r, t.text).toBeLessThanOrEqual(WALL.width / 2);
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

  it('puts the header band above the floor it is given, and the tiles below it', () => {
    const items = wallLayout(FULL, view)!.items;
    const head = items.filter((i) => i.kind !== 'tile');
    expect(Math.min(...head.map((i) => box(i).b))).toBeGreaterThanOrEqual(view.floor - 1e-9);
    expect(Math.max(...tiles(items).map((i) => box(i).t))).toBeLessThanOrEqual(view.floor);
    expect(Math.max(...items.map((i) => box(i).t))).toBeLessThanOrEqual(view.top);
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
