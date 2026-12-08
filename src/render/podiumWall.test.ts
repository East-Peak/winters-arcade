import { describe, expect, it } from 'vitest';
import { allNames, rosterFor } from '../track/courses/sponsors';
import { WALL, wallCells, type WallCell } from './podiumWall';

const roster = rosterFor('winters')!;
const cells = wallCells(roster);
const tier = (t: WallCell['tier']): WallCell[] => cells.filter((c) => c.tier === t);

describe('the step-and-repeat wall behind the podium', () => {
  it('puts the presenter once, large, across the top, in capitals', () => {
    const [title, ...more] = tier('presenter');
    expect(more).toEqual([]);
    expect(title!.text).toBe('DOLCE VITA CYCLING');
    expect(title!.x).toBeCloseTo(WALL.width / 2, 6);
    const highest = Math.max(...cells.map((c) => c.y));
    expect(title!.y).toBe(highest);
    expect(title!.width).toBeGreaterThan(WALL.width / 2);
  });

  it('draws sponsors bigger than partners and the presenter biggest of all', () => {
    const height = (t: WallCell['tier']): number => Math.min(...tier(t).map((c) => c.height));
    expect(height('presenter')).toBeGreaterThan(height('sponsor') * 1.8);
    expect(height('sponsor')).toBeGreaterThan(height('partner') * 1.3);
  });

  it('shows every sponsor and every partner, more than once across the wall', () => {
    for (const name of [...roster.sponsors, ...roster.partners]) {
      expect(cells.filter((c) => c.text === name).length).toBeGreaterThanOrEqual(2);
    }
    const known = new Set([...allNames(roster), 'DOLCE VITA CYCLING']);
    for (const c of cells) expect(known.has(c.text)).toBe(true);
  });

  it('lays the names out in rows that repeat in a brick pattern', () => {
    const rows = [...new Set(cells.filter((c) => c.tier !== 'presenter').map((c) => c.y))].sort(
      (a, b) => b - a,
    );
    expect(rows.length).toBeGreaterThanOrEqual(4);
    const tiers = rows.map((y) => cells.find((c) => c.y === y)!.tier);
    tiers.forEach((t, i) => i > 0 && expect(t).not.toBe(tiers[i - 1]));
    const xs = (y: number): number[] => cells.filter((c) => c.y === y).map((c) => c.x);
    expect(xs(rows[0]!)).not.toEqual(xs(rows[2]!).slice(0, xs(rows[0]!).length));
  });

  it('keeps every cell on the wall and clear of every other', () => {
    for (const c of cells) {
      expect(c.x - c.width / 2).toBeGreaterThanOrEqual(0);
      expect(c.x + c.width / 2).toBeLessThanOrEqual(WALL.width);
      expect(c.y - c.height / 2).toBeGreaterThanOrEqual(0);
      expect(c.y + c.height / 2).toBeLessThanOrEqual(WALL.height);
    }
    cells.forEach((a, i) =>
      cells.slice(i + 1).forEach((b) => {
        const apart =
          Math.abs(a.x - b.x) >= (a.width + b.width) / 2 ||
          Math.abs(a.y - b.y) >= (a.height + b.height) / 2;
        expect(apart).toBe(true);
      }),
    );
  });

  it('is the same wall every time', () => {
    expect(wallCells(roster)).toEqual(cells);
  });

  it('stands the names above the carpet and no higher than a wide screen shows', () => {
    for (const c of cells) {
      expect(c.y - c.height / 2).toBeGreaterThan(0.2);
      expect(c.y + c.height / 2).toBeLessThan(6.3);
    }
  });
});
