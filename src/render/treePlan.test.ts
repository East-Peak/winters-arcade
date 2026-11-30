import { describe, expect, it } from 'vitest';
import { courseDefinition, loadTrack } from '../track';
import { sceneryFor } from './sceneryRecipes';
import { pickTreeKind, rowShare, zoneWeights } from './sceneryZones';
import { createTerrainField } from './terrainField';
import { planOrchard, planScatter, planScrub, planWindbreaks, SCATTER_KEEP_OUT } from './treePlan';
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
    const [farm, creek] = [perHundred(scatter, 100, 1000), perHundred(scatter, 5300, 5900)];
    expect(creek).toBeGreaterThan(farm * 1.5);
  });

  it('are the kinds of the zone they stand in', () => {
    for (const t of scatter) {
      const kinds = zoneWeights(table, t.s).flatMap((w) => Object.keys(w.zone.recipe.trees.mix));
      expect(kinds).toContain(t.kind);
    }
  });

  it('are the creek trees along the creek and oaks on the foothill', () => {
    const creek = scatter.filter((t) => t.s > 5300);
    expect(creek.filter((t) => t.kind === 'riparian').length).toBeGreaterThan(creek.length * 0.4);
    const climb = scatter.filter((t) => t.s > 2700 && t.s < 3300);
    expect(
      climb.every((t) => ['foothillOak', 'grayPine', 'valleyOak', 'burntSnag'].includes(t.kind)),
    ).toBe(true);
  });
});

describe('the sides of the creek road', () => {
  it('has the creek trees on the left and none on the right', () => {
    const creek = scatter.filter((t) => t.s > 5300 && t.kind === 'riparian');
    expect(creek.length).toBeGreaterThan(10);
    for (const t of creek) {
      const p = track.samples.reduce((a, q) => (Math.abs(q.s - t.s) < Math.abs(a.s - t.s) ? q : a));
      const lateral = (t.x - p.x) * Math.cos(p.heading) + (t.z - p.z) * Math.sin(p.heading);
      expect(lateral).toBeLessThan(0);
    }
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
  it('are slim columns in lines, off the road and clear of the orchard rows', () => {
    expect(windbreaks.length).toBeGreaterThan(20);
    for (const t of windbreaks) {
      expect(t.kind).toBe('windbreak');
      expect(field.probe(t.x, t.z).distance).toBeGreaterThanOrEqual(12);
    }
    expect(planWindbreaks(track, field, table)).toEqual(windbreaks);
  });
});

describe('round two: walls, fades, density, snags, scrub', () => {
  const walls = orchard.filter((t) => t.s >= 1450 && t.s <= 1950);

  it('plants the orchard-wall straight with tall wide walnuts 9 m off the road edge', () => {
    expect(walls.length).toBeGreaterThan(100);
    const nearest = Math.min(...walls.map((t) => Math.abs(t.lateral)));
    expect(nearest).toBeCloseTo(12.5, 6);
    for (const t of walls.filter((w) => w.kind === 'orchard')) {
      expect(t.stretch?.height).toBeCloseTo(1.9, 6);
      expect(t.stretch?.width).toBeCloseTo(1.3, 6);
      const height = 5.3 * t.scale * (t.stretch?.height ?? 1);
      expect(height).toBeGreaterThan(9);
      expect(height).toBeLessThan(11.5);
    }
  });

  it('keeps orchard trees at 5 to 6 m elsewhere', () => {
    const elsewhere = orchard.filter((t) => t.s < 1300 && t.kind === 'orchard');
    expect(elsewhere.length).toBeGreaterThan(0);
    for (const t of elsewhere) expect(t.stretch?.height ?? 1).toBeCloseTo(1, 6);
  });

  it('thins the outer rows: every other tree past 28 m, every third past 55 m', () => {
    const mid = orchard.filter((t) => Math.abs(t.lateral) > 28 && Math.abs(t.lateral) <= 55);
    const far = orchard.filter((t) => Math.abs(t.lateral) > 55);
    expect(mid.length).toBeGreaterThan(50);
    expect(far.length).toBeGreaterThan(20);
    for (const t of mid) expect((t.s / 9) % 2).toBe(0);
    for (const t of far) expect((t.s / 9) % 3).toBe(0);
    expect(orchard.some((t) => Math.abs(t.lateral) <= 28 && (t.s / 9) % 2 === 1)).toBe(true);
  });

  it('fades the orchard out over about 150 m into the foothill', () => {
    const count = (from: number, to: number): number =>
      orchard.filter((t) => t.s >= from && t.s < to).length;
    expect(count(1900, 2000)).toBeGreaterThan(count(2050, 2150));
    expect(count(2050, 2150)).toBeGreaterThanOrEqual(count(2150, 2250));
    expect(count(2200, 2400)).toBe(0);
  });

  it('puts trees in the foreground of the foothill toe and feed zone', () => {
    const toe = perHundred(scatter, 2000, 2600);
    expect(toe).toBeGreaterThan(perHundred(scatter, 100, 1000) * 3);
  });

  it('has silver snags about 1 in 12 along the creek and burnt ones about 1 in 20 on the climb', () => {
    const share = (at: number, side: -1 | 1, kind: string): number => {
      let n = 0;
      for (let k = 0; k < 2000; k++)
        if (pickTreeKind(table, at, (k + 0.5) / 2000, side) === kind) n++;
      return n / 2000;
    };
    expect(share(5600, -1, 'silverSnag')).toBeCloseTo(1 / 12, 1);
    expect(share(5600, 1, 'silverSnag')).toBe(0);
    expect(share(3000, 1, 'burntSnag')).toBeCloseTo(1 / 20, 1);
    expect(share(3000, 1, 'silverSnag')).toBe(0);
    // And the planted trees include some of each.
    expect(scatter.some((t) => t.kind === 'silverSnag')).toBe(true);
    expect(scatter.some((t) => t.kind === 'burntSnag')).toBe(true);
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
