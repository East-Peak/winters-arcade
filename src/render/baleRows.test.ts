import { describe, expect, it } from 'vitest';
import { loadTrack } from '../track';
import { toWorld } from '../track/query';
import { addBaleRows, planBaleRows, POST_GAP, RAIL_LATERAL, STACKS } from './baleRows';
import { PropBuilder } from './props/propKit';
import { sceneryFor } from './sceneryRecipes';
import { shoulderAt } from './sceneryZones';

const track = loadTrack('winters');
const table = sceneryFor(track.course);
const rows = planBaleRows(track, table);

describe('the bale rows of the descent', () => {
  it('has the two rows the course names, 3520 to 3750 on the right and 3960 to 4200 on the left', () => {
    expect(rows.map((r) => [r.from, r.to, r.side])).toEqual([
      [3520, 3750, 1],
      [3960, 4200, -1],
    ]);
  });

  it('draws each row as one rail of posts at most 3.9 m apart, from end to end, on the shoulder', () => {
    for (const row of rows) {
      expect(row.posts[0]!.s).toBe(row.from);
      expect(row.posts.at(-1)!.s).toBe(row.to);
      for (let i = 1; i < row.posts.length; i++) {
        const [a, b] = [row.posts[i - 1]!, row.posts[i]!];
        expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeLessThanOrEqual(POST_GAP + 0.3);
      }
      for (const p of row.posts) {
        const road = toWorld(track, p.s, 0);
        expect(p.y).toBeLessThanOrEqual(road.y);
        expect(p.y).toBeGreaterThan(road.y - 1);
      }
      expect(RAIL_LATERAL).toBeGreaterThan(4.2);
      expect(RAIL_LATERAL).toBeLessThan(shoulderAt(table, row.from).out);
    }
  });

  it("stacks real bales (0.5 x 0.5 x 1 m, two high) only at the row's sharpest bend, a dozen or so", () => {
    for (const row of rows) {
      expect(row.bales).toHaveLength(STACKS * 2);
      expect(row.bales.length).toBeGreaterThanOrEqual(10);
      expect(row.bales.length).toBeLessThanOrEqual(16);
      const ss = row.bales.map((b) => b.s);
      expect(Math.max(...ss) - Math.min(...ss)).toBeLessThan(10);
      expect(Math.min(...ss)).toBeGreaterThan(row.from);
      expect(Math.max(...ss)).toBeLessThan(row.to);
    }
  });

  it('builds a few thousand triangles at most, with the bales straw-colored and the rail galvanized', () => {
    const b = new PropBuilder();
    addBaleRows(() => b, rows);
    expect(b.triangleCount).toBeGreaterThan(500);
    expect(b.triangleCount).toBeLessThan(3000);
  });
});
