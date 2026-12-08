import { describe, expect, it } from 'vitest';
import { loadTrack, toWorld } from '../track';
import type { Lake } from '../track/course';
import { planWorld } from './worldPlan';
import { createTerrainField } from './terrainField';
import { PropBuilder } from './props/propKit';
import { addLakes, levelAt, lakeGround, lakeLevels, lakeSpanAt, planLakes, inLake } from './lakes';
import { cameraPose, LANDSCAPE_RIG } from './camera';
import { inLakeAt, lakeFrames, treeKeepOutLakes } from './lakes';

const pond: Lake = {
  id: 'pond',
  name: 'Pond',
  side: 'right',
  from: 100,
  to: 500,
  shore: [
    [100, 50, 150],
    [300, 90, 250],
    [500, 50, 150],
  ],
};

describe('the span of a lake at a place on the road', () => {
  it('is the shore distances read between the rows, and nothing off the stretch', () => {
    expect(lakeSpanAt(pond, 100)).toEqual({ near: 50, far: 150 });
    expect(lakeSpanAt(pond, 200)).toEqual({ near: 70, far: 200 });
    expect(lakeSpanAt(pond, 500)).toEqual({ near: 50, far: 150 });
    expect(lakeSpanAt(pond, 99)).toBeNull();
    expect(lakeSpanAt(pond, 501)).toBeNull();
  });
});

describe('the level of the water', () => {
  it('sits below the road everywhere, and rises or falls no faster than the road does', () => {
    const levels = lakeLevels([10, 12, 20, 11, 10, 9, 9, 9], 25);
    levels.forEach((y, i) => expect(y).toBeLessThan([10, 12, 20, 11, 10, 9, 9, 9][i]!));
    for (let i = 1; i < levels.length; i++) {
      expect(Math.abs(levels[i]! - levels[i - 1]!)).toBeLessThanOrEqual(8);
    }
  });
});

describe('the ground under a lake', () => {
  const level = 100;
  const g = (lateral: number, height = 105, s = 300) =>
    lakeGround([pond], () => level, s, lateral, height);

  it('is the ground itself on the road, off the stretch and on the other side', () => {
    expect(g(2)).toBe(105);
    expect(g(-120)).toBe(105);
    expect(g(120, 105, 50)).toBe(105);
  });

  it('comes down to the water level at the near shore and below it in the lake', () => {
    expect(g(90)).toBeLessThanOrEqual(level);
    expect(g(150)).toBeLessThan(level);
    expect(g(150)).toBeGreaterThan(level - 10);
  });

  it('falls steadily from the shoulder to the shore, never up, and never lifts low ground', () => {
    let last = Infinity;
    for (let l = 5; l <= 90; l += 5) {
      const h = g(l);
      expect(h).toBeLessThanOrEqual(last);
      last = h;
    }
    expect(g(150, 80)).toBe(80);
  });

  it('is the ground again past the far shore', () => {
    expect(g(400)).toBe(105);
  });
});

describe('what is in a lake', () => {
  it('says whether a point is in the water, or within a margin of it', () => {
    expect(inLake([pond], 300, 150, 0)).toBe(true);
    expect(inLake([pond], 300, 40, 0)).toBe(false);
    expect(inLake([pond], 300, 85, 10)).toBe(true);
    expect(inLake([pond], 300, -150, 0)).toBe(false);
  });
});

describe('Berkeley Hills’ reservoirs', () => {
  const track = loadTrack('berkeley');
  const field = createTerrainField(track);
  const plan = planLakes(track);
  const lakes = plan.map((p) => p.lake);

  it('lie below the road, with the ground cut down to them where they are seen from it', () => {
    for (const p of plan) {
      for (let s = p.lake.from + 200; s < p.lake.to; s += 150) {
        const span = lakeSpanAt(p.lake, s)!;
        const sign = p.lake.side === 'right' ? 1 : -1;
        const at = toWorld(track, s, sign * (span.near + 40));
        expect(field.heightAt(at.x, at.z), `${p.lake.id} ${s}`).toBeLessThan(
          toWorld(track, s, 0).y,
        );
      }
    }
  });

  it('give trees no place in the water', () => {
    const keep = treeKeepOutLakes(track);
    const s = 1000;
    const span = lakeSpanAt(lakes[0]!, s)!;
    const mid = toWorld(track, s, (span.near + span.far) / 2);
    expect(keep(mid.x, mid.z, 4)).toBe(true);
    const road = toWorld(track, s, 2);
    expect(keep(road.x, road.z, 4)).toBe(false);
  });

  it('are one flat mesh of one color pair, no texture', () => {
    const tiles: PropBuilder[] = [];
    const tileOf = (): PropBuilder => {
      const t = new PropBuilder();
      tiles.push(t);
      return t;
    };
    addLakes(tileOf, track);
    expect(tiles.length).toBeGreaterThan(0);
    const g = tiles[0]!.build();
    expect(g.getAttribute('uv')).toBeUndefined();
    expect(g.getAttribute('position').count).toBeGreaterThan(0);
  });

  it('have no planned tree standing in the water', () => {
    const world = planWorld(track, field, 1.5);
    const grid = lakeFrames(track);
    const trees = world.treeLists.flat();
    expect(trees.length).toBeGreaterThan(50);
    expect(trees.filter((t) => inLakeAt(grid, t.x, t.z, 0))).toEqual([]);
  });
});

describe('seeing the reservoirs from the saddle', () => {
  const track = loadTrack('berkeley');
  const field = createTerrainField(track);
  const plans = planLakes(track);

  it('draws a mesh with triangles for each lake', () => {
    for (const p of plans) {
      const builders: PropBuilder[] = [];
      addLakes(() => {
        const b = new PropBuilder();
        builders.push(b);
        return b;
      }, track);
      const tris = builders.reduce((n, b) => n + b.build().getAttribute('position').count / 3, 0);
      expect(tris, p.lake.id).toBeGreaterThan(40);
    }
  });

  it('puts the near shore 24 to 64 m from the road, and the far shore at least 250 m beyond it', () => {
    for (const { lake } of plans) {
      for (const [i, [, near, far]] of lake.shore.entries()) {
        expect(near).toBeGreaterThanOrEqual(24);
        expect(near).toBeLessThanOrEqual(64);
        // The water narrows to a point over the first and last few rows.
        if (i >= 5 && i < lake.shore.length - 5) expect(far - near).toBeGreaterThanOrEqual(250);
      }
    }
  });

  it('is in sight from the chase camera: the ground between never rises above the line to the water', () => {
    const blocked: string[] = [];
    for (const { lake } of plans) {
      for (let s = lake.from + 150; s <= lake.to - 250; s += 100) {
        const eye = cameraPose(track, s, 0, LANDSCAPE_RIG).position;
        for (const ahead of [60, 100, 150]) {
          const span = lakeSpanAt(lake, s + ahead)!;
          const sign = lake.side === 'right' ? 1 : -1;
          const target = toWorld(track, s + ahead, sign * (span.near + 15));
          const level = planLakes(track).find((p) => p.lake === lake)!;
          const y = levelAt(level, s + ahead);
          for (let k = 1; k < 40; k++) {
            const t = k / 40;
            const [x, z] = [eye.x + (target.x - eye.x) * t, eye.z + (target.z - eye.z) * t];
            const rayY = eye.y + (y - eye.y) * t;
            // A metre of room: where the road bends back across the line, its own bed grazes it.
            if (field.heightAt(x, z) > rayY + 1.0) {
              blocked.push(`${lake.id} s=${s} ahead=${ahead}`);
              break;
            }
          }
        }
      }
    }
    expect(blocked).toEqual([]);
  });

  it('has no road of the lap inside a lake or its bank', () => {
    const grid = lakeFrames(track);
    const inside = track.samples.filter((p) => inLakeAt(grid, p.x, p.z, 20)).map((p) => p.s);
    expect(inside).toEqual([]);
  });

  it('lets the lake ends curve back: the water narrows to nothing at each end', () => {
    for (const { lake } of plans) {
      for (const s of [lake.from, lake.to]) {
        const span = lakeSpanAt(lake, s)!;
        expect(span.far - span.near).toBeLessThan(30);
      }
    }
  });
});
