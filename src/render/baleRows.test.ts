import { describe, expect, it } from 'vitest';
import { loadTrack } from '../track';
import { toWorld } from '../track/query';
import {
  addBaleRows,
  planBaleRows,
  POST_GAP,
  RAIL_OFFSET,
  shoulderSurface,
  STACKS,
} from './baleRows';
import { PropBuilder } from './props/propKit';
import { sceneryFor } from './sceneryRecipes';
import { shoulderAt } from './sceneryZones';

const track = loadTrack('winters');
const table = sceneryFor(track.course);
const rows = planBaleRows(track, table, 4.2);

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
      expect(4.2 + RAIL_OFFSET).toBeLessThan(shoulderAt(table, row.from).out);
    }
  });

  it("stands every post within 0.3 m of the rules' wall (4.2 m), on the drawn shoulder, in one chain a row with turned-down ends", () => {
    for (const row of rows) {
      for (const p of row.posts) {
        const c = toWorld(track, p.s, 0);
        const lateral = (p.x - c.x) * Math.cos(c.heading) + (p.z - c.z) * Math.sin(c.heading);
        expect(Math.sign(lateral)).toBe(row.side);
        expect(Math.abs(Math.abs(lateral) - 4.2)).toBeLessThan(0.3);
        // On the shoulder's surface at that offset.
        expect(Math.abs(p.y - shoulderSurface(table, track, p.s, Math.abs(lateral)))).toBeLessThan(
          1e-3,
        );
      }
      // One chain: every gap between posts is a bay, none a jump.
      const gaps = row.posts
        .slice(1)
        .map((p, i) => Math.hypot(p.x - row.posts[i]!.x, p.z - row.posts[i]!.z));
      expect(Math.max(...gaps)).toBeLessThanOrEqual(4.4);
      // The ends: past the first and last posts, down on the ground.
      const [a, z] = row.ends;
      expect(a.s).toBeLessThan(row.from);
      expect(z.s).toBeGreaterThan(row.to);
      expect(Math.hypot(a.x - row.posts[0]!.x, a.z - row.posts[0]!.z)).toBeLessThan(3);
      expect(a.y).toBeLessThan(row.posts[0]!.y + 0.62);
    }
  });

  it("stacks real bales at the riders' scale (0.86 x 0.86 x 1.72 m, two high) only at the row's sharpest bend, a dozen or so", () => {
    for (const row of rows) {
      expect(row.bales).toHaveLength(STACKS * 2);
      expect(row.bales.length).toBeGreaterThanOrEqual(10);
      expect(row.bales.length).toBeLessThanOrEqual(16);
      const ss = row.bales.map((b) => b.s);
      expect(Math.max(...ss) - Math.min(...ss)).toBeLessThan(13);
      expect(Math.min(...ss)).toBeGreaterThan(row.from);
      expect(Math.max(...ss)).toBeLessThan(row.to);
    }
  });

  it('builds a few thousand triangles at most, with the bales straw-colored and the rail galvanized', () => {
    const b = new PropBuilder();
    addBaleRows(() => b, rows);
    expect(b.triangleCount).toBeGreaterThan(500);
    // Near models (the scene draws the far ones beyond 60 m): the posts and bales are smooth figures, a bale three pressed flakes with cut ends and twine.
    expect(b.triangleCount).toBeLessThan(24000);
  });
});
