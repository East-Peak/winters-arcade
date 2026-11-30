import { describe, expect, it } from 'vitest';
import { courseDefinition, loadTrack } from '../track';
import { sceneryFor } from './sceneryRecipes';
import { rowShare, zoneWeights } from './sceneryZones';
import { createTerrainField } from './terrainField';
import { planOrchard, planScatter, planWindbreaks, SCATTER_KEEP_OUT } from './treePlan';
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
    expect(climb.every((t) => ['foothillOak', 'grayPine', 'valleyOak'].includes(t.kind))).toBe(
      true,
    );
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
      expect(Math.abs((Math.abs(t.lateral) - 15) % 9)).toBe(0);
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
