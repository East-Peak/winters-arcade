import { describe, expect, it } from 'vitest';
import { courseDefinition, loadTrack } from '../track';
import { planRoadside } from './roadside';
import { sceneryFor } from './sceneryRecipes';
import { rowShare, zoneWeights } from './sceneryZones';
import { createTerrainField } from './terrainField';
import {
  planCreekTrees,
  planGroves,
  planOrchard,
  planScatter,
  planScrub,
  planWindbreaks,
  SCATTER_KEEP_OUT,
  sideOf,
} from './treePlan';
import { TREE_SHAPES } from './trees';

const track = loadTrack('winters');
const field = createTerrainField(track);
const table = sceneryFor(track.course);
const scatter = planScatter(field, table, track);
const orchard = planOrchard(track, field, table, null);
const windbreaks = planWindbreaks(track, field, table);

const perHundred = (trees: readonly { s: number }[], from: number, to: number): number =>
  (trees.filter((t) => t.s >= from && t.s < to).length / (to - from)) * 100;

describe('the scattered trees of the full lap', () => {
  it('are the same trees every time', () => {
    expect(planScatter(field, table, track)).toEqual(scatter);
  });

  it('keep off the road: the old 13 m, and more for a wide crown', () => {
    expect(scatter.length).toBeGreaterThan(500);
    for (const t of scatter) {
      const d = field.probe(t.x, t.z).distance;
      expect(d).toBeGreaterThanOrEqual(SCATTER_KEEP_OUT);
      expect(d).toBeGreaterThanOrEqual(TREE_SHAPES[t.kind].crown * t.scale + track.roadWidth / 2);
    }
  });

  it('stand on the ground, a little sunk', () => {
    for (const t of scatter.slice(0, 200))
      expect(t.y).toBeCloseTo(field.heightAt(t.x, t.z) - 0.3, 6);
  });

  it('are thin on the farmland and thick along the creek', () => {
    const [farm, creek] = [perHundred(scatter, 100, 1000), perHundred(scatter, 4660, 5200)];
    expect(creek).toBeGreaterThan(farm * 1.5);
    // Past the creek's last bridge (5219) the trees stand scattered: no more than the farmland's.
    expect(perHundred(scatter, 5300, 5500)).toBeLessThan(farm * 2);
  });

  it('are the kinds of the zone they stand in', () => {
    for (const t of scatter) {
      const kinds = zoneWeights(table, t.s).flatMap((w) => Object.keys(w.zone.recipe.trees.mix));
      expect(kinds).toContain(t.kind);
    }
  });

  it('are valley oaks and the creek trees on the flat, oaks and a few gray pines on the climb', () => {
    const creek = scatter.filter((t) => t.s > 5300);
    expect(creek.every((t) => ['riparian', 'valleyOak', 'silverSnag'].includes(t.kind))).toBe(true);
    const climb = scatter.filter((t) => t.s > 2700 && t.s < 3300);
    expect(climb.every((t) => ['foothillOak', 'grayPine', 'valleyOak'].includes(t.kind))).toBe(
      true,
    );
    expect(climb.filter((t) => t.kind === 'grayPine').length).toBeLessThan(climb.length * 0.08);
  });
});

describe('the sides of the creek road', () => {
  it('has the creek trees on the left and none on the right', () => {
    const creek = [...scatter, ...planCreekTrees(track, field, table)].filter(
      (t) => t.s > 4600 && t.kind === 'riparian',
    );
    expect(creek.length).toBeGreaterThan(10);
    for (const t of creek) expect(sideOf(track, t.s, t.x, t.z)).toBe(-1);
  });
});

describe('the orchard rows of the full lap', () => {
  it('stand where the zones say, in a strict grid', () => {
    expect(orchard.length).toBeGreaterThan(100);
    for (const t of orchard) {
      expect(['orchard', 'almond']).toContain(t.kind);
      expect(rowShare(table, t.s, 'orchard') + rowShare(table, t.s, 'almond')).toBeGreaterThan(0);
      expect(t.s % 9).toBe(0);
      expect([12.5, 15].some((first) => (Math.abs(t.lateral) - first) % 9 === 0)).toBe(true);
    }
  });

  it('keep the old 12 m off the road', () => {
    for (const t of orchard) expect(field.probe(t.x, t.z).distance).toBeGreaterThanOrEqual(12);
  });

  it('are the same every time', () => {
    expect(planOrchard(track, field, table, null)).toEqual(orchard);
  });

  it('stand only around the feed zone on a course whose zones plant none', () => {
    const slice = loadTrack('slice');
    const sliceField = createTerrainField(slice);
    const none = planOrchard(slice, sliceField, sceneryFor(courseDefinition('slice')), null);
    expect(none).toEqual([]);
    const span = planOrchard(slice, sliceField, sceneryFor(courseDefinition('slice')), {
      from: 100,
      to: 300,
    });
    expect(span.length).toBeGreaterThan(20);
    for (const t of span) expect(t.s).toBeGreaterThanOrEqual(100);
    for (const t of span) expect(t.s).toBeLessThanOrEqual(300);
  });
});

describe('the windbreaks of the full lap', () => {
  it('has none before the valley (the study shows no hedge rows there); the valley has tree lines in its fields, 28 to 40 m out', () => {
    expect(windbreaks.filter((t) => t.s < 4300)).toEqual([]);
    const valley = windbreaks.filter((t) => t.s >= 4300);
    expect(valley.length).toBeGreaterThan(40);
    for (const t of valley) expect(Math.abs(t.lateral)).toBeGreaterThanOrEqual(28);
  });
});

describe('round two: orchard, density, scrub', () => {
  const timm = orchard.filter((t) => t.s >= 1400 && t.s <= 2000);

  it('has no tall walnut walls on the hay and homes stretch: a little orchard at its natural size', () => {
    const rows = timm.length;
    const full = orchard.filter((t) => t.s >= 150 && t.s <= 460).length;
    expect(rows).toBeLessThan(full * 0.5);
    for (const t of timm) expect(t.stretch?.height ?? 1).toBeCloseTo(1, 6);
  });

  it('keeps orchard trees at 5 to 6 m everywhere', () => {
    for (const t of orchard.filter((t) => t.kind === 'orchard'))
      expect(t.stretch?.height ?? 1).toBeCloseTo(1, 6);
  });

  it('thins the outer rows: every other tree past 20 m, every third past 45 m', () => {
    const mid = orchard.filter((t) => Math.abs(t.lateral) > 20 && Math.abs(t.lateral) <= 45);
    const far = orchard.filter((t) => Math.abs(t.lateral) > 45);
    expect(mid.length).toBeGreaterThan(50);
    expect(far.length).toBeGreaterThan(20);
    for (const t of mid) expect((t.s / 9) % 2).toBe(0);
    for (const t of far) expect((t.s / 9) % 3).toBe(0);
    expect(orchard.some((t) => Math.abs(t.lateral) <= 20 && (t.s / 9) % 2 === 1)).toBe(true);
  });

  it('plants no orchard in the foothill, the climb or the descent', () => {
    expect(orchard.filter((t) => t.s >= 2000 && t.s < 4600)).toEqual([]);
  });

  it('keeps the foreground of the foothill and feed zone a little denser than the straight', () => {
    const toe = perHundred(scatter, 2000, 2600);
    expect(toe).toBeGreaterThan(perHundred(scatter, 100, 1000) * 1.5);
  });

  it('scatters scrub in clumps of three to five on the climb and descent, 25 m or more off the road', () => {
    const scrub = planScrub(field, table, track);
    expect(scrub.length).toBeGreaterThan(100);
    expect(planScrub(field, table, track)).toEqual(scrub);
    for (const t of scrub) {
      expect(t.kind).toBe('scrub');
      expect(t.s).toBeGreaterThan(2500);
      expect(t.s).toBeLessThan(4400);
      expect(field.probe(t.x, t.z).distance).toBeGreaterThanOrEqual(25);
    }
    // Every mound has two to four neighbours within 4 m: a clump, not a speckle.
    let alone = 0;
    for (const t of scrub) {
      const near = scrub.filter((u) => u !== t && Math.hypot(u.x - t.x, u.z - t.z) < 4.5).length;
      if (near < 2) alone++;
    }
    expect(alone / scrub.length).toBeLessThan(0.1);
  });
});

describe('the orchard sides of the first straight', () => {
  const sideCount = (side: number, from: number, to: number): number =>
    orchard.filter((t) => t.s >= from && t.s < to && Math.sign(t.lateral) === side).length;

  it('has the left continuous and the right in parts, from the start to the end of the orchard', () => {
    const [left, right] = [sideCount(-1, 150, 460), sideCount(1, 150, 460)];
    expect(left).toBeGreaterThan(80);
    expect(right).toBeGreaterThan(15);
    expect(right).toBeLessThan(left * 0.9);
  });

  it('stops where the study says: none from 480 to the first houses', () => {
    expect(orchard.filter((t) => t.s > 500 && t.s < 1400)).toEqual([]);
  });
});

describe('the creek trees', () => {
  const creekTrees = planCreekTrees(track, field, table);

  it('are a line of riparian trees and oaks on the left, along the creek, off the road', () => {
    const long = creekTrees.filter((t) => t.s >= 4640 && t.s <= 5234);
    expect(long.length).toBeGreaterThan(50);
    for (const t of creekTrees) {
      expect(['riparian', 'valleyOak']).toContain(t.kind);
      expect(sideOf(track, t.s, t.x, t.z)).toBe(-1);
      expect(field.probe(t.x, t.z).distance).toBeGreaterThanOrEqual(12);
      expect(field.probe(t.x, t.z).distance).toBeLessThanOrEqual(52);
    }
    expect(long.filter((t) => t.kind === 'riparian').length).toBeGreaterThan(long.length * 0.5);
  });

  it('stand along the creek and by the dam, none where no water runs (5240 to 5365, and past the dam)', () => {
    expect(creekTrees.filter((t) => t.s >= 5240 && t.s <= 5365)).toEqual([]);
    expect(creekTrees.filter((t) => t.s >= 5495)).toEqual([]);
    for (const t of creekTrees) {
      const inside = [
        [4640, 5234],
        [5380, 5478],
      ].some(([a, b]) => t.s >= a! - 15 && t.s <= b! + 15);
      expect(inside).toBe(true);
    }
  });

  it('are the same every time', () => {
    expect(planCreekTrees(track, field, table)).toEqual(creekTrees);
  });
});

describe('the orchard at the finish', () => {
  const plan = planRoadside(track, field, table, 1.5);
  const clear = (x: number, z: number): boolean =>
    plan.footprints.some((f) => (x - f.x) ** 2 + (z - f.z) ** 2 < f.r * f.r);
  const rows = planOrchard(track, field, table, null, clear);
  const at = (side: number, from: number, to: number) =>
    rows.filter((t) => t.s >= from && t.s <= to && Math.sign(t.lateral) === side);

  it('starts just past the school and the line (5547) on both sides, and runs on to the town at the end of the lap', () => {
    expect(at(1, 5550, 5999).length).toBeGreaterThan(40);
    expect(at(-1, 5550, 5999).length).toBeGreaterThan(40);
    // None at the line and the canal: the crowd, the tents and the open ground there.
    expect(at(1, 5400, 5545)).toEqual([]);
    expect(at(-1, 5400, 5545)).toEqual([]);
  });

  it('thins out over the last 74 m as the road comes back into town', () => {
    const per = (from: number, to: number) => at(1, from, to).length + at(-1, from, to).length;
    expect(per(5926, 5963)).toBeGreaterThan(per(5963, 6000));
  });

  it('leaves the school and its yard on the left clear of trees', () => {
    expect(at(-1, 5518, 5572).filter((t) => Math.abs(t.lateral) < 50)).toEqual([]);
  });

  it('keeps a line of creek trees on the left by the dam, before the bridge', () => {
    const creek = planCreekTrees(track, field, table).filter((t) => t.s >= 5368 && t.s <= 5490);
    expect(creek.length).toBeGreaterThanOrEqual(3);
    for (const t of creek) expect(sideOf(track, t.s, t.x, t.z)).toBe(-1);
  });
});

describe('the oak groves of the empty stretches', () => {
  const groves = planGroves(track, field, table);

  it('plants a small grove of 5 to 9 oaks at each place the recipes name, 6 groves in all', () => {
    expect(groves.length).toBeGreaterThanOrEqual(30);
    expect(groves.length).toBeLessThanOrEqual(54);
    for (const s of [2740, 3065, 3350, 3520, 3700, 4160]) {
      const near = groves.filter((t) => Math.abs(t.s - s) < 30);
      expect(near.length, `grove at ${s}`).toBeGreaterThanOrEqual(5);
      expect(near.length, `grove at ${s}`).toBeLessThanOrEqual(9);
    }
  });

  it('are oaks of the existing kinds, off the road by their own crown and clear of buildings', () => {
    for (const t of groves) {
      expect(['valleyOak', 'foothillOak']).toContain(t.kind);
      const d = field.probe(t.x, t.z).distance;
      expect(d).toBeGreaterThan(TREE_SHAPES[t.kind].crown * t.scale + 6);
    }
    const blocked = planGroves(track, field, table, () => true);
    expect(blocked).toEqual([]);
  });
});
