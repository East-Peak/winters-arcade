import { describe, expect, it } from 'vitest';
import { allNames, rosterFor } from '../track/courses/sponsors';
import { podiumPlan, PODIUM_TOP } from './podiumStage';
import { CAP, setLines, WALL, wallCells, type WallCell } from './podiumWall';

const roster = rosterFor('winters')!;
const cells = wallCells(roster);
const tier = (t: WallCell['tier']): WallCell[] => cells.filter((c) => c.tier === t);

/** Where the riders stand in front of the wall: boxes, bodies, heads and raised arms, in the wall's own x and height. */
function riderZones(): { x0: number; x1: number; y0: number; y1: number }[] {
  const half = WALL.width / 2;
  return podiumPlan().flatMap((slot) => {
    const x = half + slot.x;
    // The winner's hands go up in a V to 3.3 m over the box; the others wave one hand to about 3.0 (taken as both, to be safe).
    const hands = slot.place === 1 ? 3.3 : 3.0;
    const arm = (side: -1 | 1) => ({
      x0: x + (side > 0 ? 0.4 : -1.1),
      x1: x + (side > 0 ? 1.1 : -0.4),
      y0: slot.top + 2.4,
      y1: slot.top + hands,
    });
    return [
      { x0: x - slot.width / 2, x1: x + slot.width / 2, y0: 0, y1: slot.top },
      // The body to the shoulders, then the head.
      { x0: x - 0.45, x1: x + 0.45, y0: slot.top, y1: slot.top + 2.3 },
      { x0: x - 0.3, x1: x + 0.3, y0: slot.top + 2.3, y1: slot.top + 2.95 },
      arm(-1),
      arm(1),
    ];
  });
}

/** The share of a cell's box that a rider or a box stands in front of. */
function covered(c: WallCell): number {
  const [x0, x1, y0, y1] = [
    c.x - c.width / 2,
    c.x + c.width / 2,
    c.y - c.height / 2,
    c.y + c.height / 2,
  ];
  let hidden = 0;
  // A fine grid over the cell: the zones overlap one another, so count points, not areas.
  const n = 24;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const x = x0 + ((i + 0.5) / n) * (x1 - x0);
      const y = y0 + ((j + 0.5) / n) * (y1 - y0);
      if (riderZones().some((z) => x >= z.x0 && x <= z.x1 && y >= z.y0 && y <= z.y1)) hidden++;
    }
  }
  return hidden / (n * n);
}

describe('the backdrop behind the podium', () => {
  it('is a little wider than the three boxes, and stands on legs: its lower edge is above the road', () => {
    const boxes = podiumPlan();
    const span = Math.max(...boxes.map((b) => b.x + b.width / 2)) * 2;
    expect(WALL.width).toBeGreaterThan(span);
    expect(WALL.width).toBeLessThan(span * 1.3);
    expect(WALL.bottom).toBeGreaterThan(PODIUM_TOP - 0.2);
    expect(WALL.top - WALL.bottom).toBeCloseTo(WALL.height, 9);
    expect(WALL.pixels.width / WALL.pixels.height).toBeCloseTo(WALL.width / WALL.height, 2);
  });

  it('puts the presenter once, on one line across the top, with capitals about 0.45 m', () => {
    const [title, ...more] = tier('presenter');
    expect(more).toEqual([]);
    expect(title!.text).toBe('DOLCE VITA CYCLING');
    expect(title!.lines).toEqual(['DOLCE VITA CYCLING']);
    expect(title!.x).toBeCloseTo(WALL.width / 2, 9);
    expect(title!.cap).toBeGreaterThan(0.4);
    expect(title!.cap).toBeLessThan(0.5);
    expect(title!.y).toBe(Math.max(...cells.map((c) => c.y)));
    expect(title!.width).toBeLessThan(WALL.width);
  });

  it('sets the sponsors in capitals of about 0.28 m and the partners about 0.2 m', () => {
    expect(CAP.sponsor).toBeCloseTo(0.28, 2);
    expect(CAP.partner).toBeCloseTo(0.2, 2);
    for (const c of tier('sponsor')) expect(c.cap).toBe(CAP.sponsor);
    for (const c of tier('partner')) expect(c.cap).toBe(CAP.partner);
  });

  it('shows every sponsor and every partner at least twice, in rows that repeat', () => {
    for (const name of [...roster.sponsors, ...roster.partners]) {
      expect(cells.filter((c) => c.text === name).length).toBeGreaterThanOrEqual(2);
    }
    const known = new Set([...allNames(roster), 'DOLCE VITA CYCLING']);
    for (const c of cells) expect(known.has(c.text)).toBe(true);
    const rows = [...new Set(cells.filter((c) => c.tier !== 'presenter').map((c) => c.y))];
    expect(rows.length).toBeGreaterThanOrEqual(5);
  });

  it('offsets each row from the row of the same tier above it', () => {
    const rows = [...new Set(cells.filter((c) => c.tier !== 'presenter').map((c) => c.y))].sort(
      (a, b) => b - a,
    );
    const first = (y: number): WallCell =>
      cells.filter((c) => c.y === y).sort((a, b) => a.x - b.x)[0]!;
    rows.forEach((y, i) => {
      const above = rows
        .slice(0, i)
        .filter((r) => first(r).tier === first(y).tier)
        .at(-1);
      if (above !== undefined) expect(first(y).x).not.toBeCloseTo(first(above).x, 1);
    });
  });

  it('keeps every cell on the board and clear of every other', () => {
    for (const c of cells) {
      expect(c.x - c.width / 2).toBeGreaterThanOrEqual(0);
      expect(c.x + c.width / 2).toBeLessThanOrEqual(WALL.width);
      expect(c.y - c.height / 2).toBeGreaterThanOrEqual(WALL.bottom);
      expect(c.y + c.height / 2).toBeLessThanOrEqual(WALL.top);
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

  it('shows every name at least 60% clear of the riders and the boxes in at least one place', () => {
    for (const name of [...roster.sponsors, ...roster.partners]) {
      const best = Math.min(...cells.filter((c) => c.text === name).map(covered));
      expect(best, name).toBeLessThanOrEqual(0.4);
    }
  });

  it('stands the presenter above the raised hands of the winner', () => {
    const [title] = tier('presenter');
    expect(title!.y - title!.cap / 2).toBeGreaterThan(PODIUM_TOP + 3.3);
  });

  it('sets a long name on two lines and a short one on one', () => {
    expect(setLines('One Wealth Advisors')).toEqual(['One Wealth', 'Advisors']);
    expect(setLines('Pink Puffin Bicycles')).toEqual(['Pink Puffin', 'Bicycles']);
    expect(setLines('RacelineIQ')).toEqual(['RacelineIQ']);
    expect(setLines('Reserve Wheels')).toEqual(['Reserve', 'Wheels']);
  });

  it('is the same board every time', () => {
    expect(wallCells(roster)).toEqual(cells);
  });
});
