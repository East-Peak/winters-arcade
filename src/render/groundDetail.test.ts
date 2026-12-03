import { describe, expect, it } from 'vitest';
import { loadTrack } from '../track';
import { planRoadside } from './roadside';
import { withRunOut } from './runout';
import { sceneryFor } from './sceneryRecipes';
import { shoulderAt } from './sceneryZones';
import { createTerrainField } from './terrainField';
import {
  DETAIL_CHUNK,
  detailChunks,
  PATCH_REACH,
  planDetail,
  TIGHT,
  TUFT_REACH,
} from './groundDetail';

const track = withRunOut(loadTrack('winters'));
const field = createTerrainField(track);
const table = sceneryFor(track.course);
const roadside = planRoadside(track, field, table, 1.5);
const avoid = (): boolean => false;
const plan = (from: number, to: number, keep = avoid) =>
  planDetail({ track, field, table, strips: roadside.strips, clear: keep }, from, to);

describe('the ground detail of a stretch', () => {
  it('splits the lap into chunks of 250 m that cover it whole', () => {
    const chunks = detailChunks(track.length);
    expect(DETAIL_CHUNK).toBe(250);
    expect(chunks[0]!.from).toBe(0);
    expect(chunks[chunks.length - 1]!.to).toBeGreaterThanOrEqual(track.length);
    for (let i = 1; i < chunks.length; i++) expect(chunks[i]!.from).toBe(chunks[i - 1]!.to);
  });

  it('puts dry-grass tufts and flower patches within 25 m of the road, none on the shoulder', () => {
    const d = plan(2800, 3050);
    expect(d.tufts.length).toBeGreaterThan(60);
    expect(d.flowers.length).toBeGreaterThan(8);
    for (const t of [...d.tufts, ...d.flowers]) {
      const out = shoulderAt(table, t.s).out;
      expect(Math.abs(t.lateral)).toBeGreaterThanOrEqual(out + 1.4);
      expect(Math.abs(t.lateral)).toBeLessThanOrEqual(TUFT_REACH);
    }
  });

  it('is the same every time, and a chunk holds only what lies in its own span of the lap', () => {
    expect(plan(2800, 3050).tufts).toEqual(plan(2800, 3050).tufts);
    for (const t of plan(2800, 3050).tufts) {
      expect(t.s).toBeGreaterThanOrEqual(2800);
      expect(t.s).toBeLessThan(3050);
    }
  });

  it('keeps off what is taken: nothing grows where the ground is cleared', () => {
    const d = plan(2800, 3050, () => true);
    expect(d.tufts).toEqual([]);
    expect(d.flowers).toEqual([]);
    expect(d.rows).toEqual([]);
  });

  it('keeps off the drives: no tuft or verge stands on a gravel strip', () => {
    const strip = roadside.strips.find((s) => s.s > 2700 && s.s < 3300)!;
    const d = plan(strip.s - 60, strip.s + 60);
    for (const t of d.tufts) {
      if (Math.sign(t.lateral) !== strip.side) continue;
      const on =
        Math.abs(t.s - strip.s) < strip.width / 2 + 0.5 &&
        Math.abs(t.lateral) > strip.from &&
        Math.abs(t.lateral) < strip.to;
      expect(on).toBe(false);
    }
  });

  it('lays a soft verge on both sides: two bands, the darker one nearest the shoulder, no gaps in the run', () => {
    const d = plan(2800, 3050);
    expect(d.verges.length).toBeGreaterThan(40);
    for (const v of d.verges) {
      expect(v.to).toBeGreaterThan(v.from);
      expect(v.shade).toBeLessThan(1);
    }
    const near = d.verges.filter((v) => v.band === 0);
    const far = d.verges.filter((v) => v.band === 1);
    expect(near.length).toBe(far.length);
    expect(near[0]!.shade).toBeLessThan(far[0]!.shade);
  });

  it('draws furrows in the farm fields of the valley, in lines 6 m apart, and none on the hills', () => {
    const valley = plan(4300, 4630);
    expect(valley.rows.length).toBeGreaterThan(20);
    expect(plan(2800, 3050).rows).toEqual([]);
    for (const r of valley.rows) expect(Math.abs(r.lateral)).toBeGreaterThan(12);
  });
});

describe('the colour patches of the ground near the road', () => {
  it('lie within 40 m of the road in hexagons 2 to 6 m across, on both sides, over every 250 m', () => {
    const d = plan(2800, 3050);
    expect(d.patches.length).toBeGreaterThan(30);
    for (const p of d.patches) {
      const out = shoulderAt(table, p.s).out;
      expect(Math.abs(p.lateral)).toBeGreaterThanOrEqual(out + 2);
      expect(Math.abs(p.lateral)).toBeLessThanOrEqual(PATCH_REACH);
      expect(p.radius).toBeGreaterThanOrEqual(2.2);
      expect(p.radius).toBeLessThanOrEqual(6);
    }
    expect(d.patches.some((p) => p.lateral < 0)).toBe(true);
    expect(d.patches.some((p) => p.lateral > 0)).toBe(true);
  });

  it('are in several tones, and none where the ground is cleared', () => {
    expect(new Set(plan(2800, 3050).patches.map((p) => p.color)).size).toBeGreaterThan(8);
    expect(plan(2800, 3050, () => true).patches).toEqual([]);
  });

  it('thickens the tufts: soft low clumps, 2 to 4 to a step of 4 m', () => {
    const d = plan(2800, 3050);
    expect(d.tufts.length).toBeGreaterThan(200);
    for (const t of d.tufts) expect(t.size).toBeLessThanOrEqual(0.6);
  });
});

describe('furrows on curves', () => {
  it('never fan out: where the road bends tightly the rows run along it, never across', () => {
    const d = plan(4300, 5990);
    const across = d.rows.filter((r) => r.s1 - r.s0 < 5);
    expect(across.length).toBeGreaterThan(0);
    for (const r of across) {
      const sample = track.samples[Math.round(r.s / track.step)]!;
      expect(Math.abs(sample.curvature), `across row at ${Math.round(r.s)}`).toBeLessThan(TIGHT);
    }
  });
});
