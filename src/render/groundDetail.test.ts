import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { loadTrack } from '../track';
import { planRoadside } from './roadside';
import { withRunOut } from './runout';
import { sceneryFor } from './sceneryRecipes';
import { shoulderAt } from './sceneryZones';
import { createTerrainField } from './terrainField';
import { MeshBuilder } from './meshBuilder';
import {
  addDetail,
  addDetailStep,
  addGrowth,
  FLAT_STEPS,
  DETAIL_CHUNK,
  detailChunks,
  GROWTH_PIECES,
  GROWTH_REACH,
  growthSpans,
  PATCH_REACH,
  planDetail,
  planDetailSteps,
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

describe('the irrigation ditch of the valley', () => {
  const d = plan(4300, 4450);

  it('is a continuous channel cut into the ground: water between two low banks, 4 m pieces end to end, on the right', () => {
    expect(d.ditches.length).toBeGreaterThan(20);
    const water = d.ditches.filter((r) => r.part === 'water');
    const banks = d.ditches.filter((r) => r.part === 'bank');
    expect(water.length).toBeGreaterThan(8);
    expect(banks.length).toBe(water.length * 2);
    for (const r of d.ditches) expect(r.side).toBe(1);
    // End to end: each water piece starts where the last one ended, but at the lane's crossing.
    const sorted = [...water].sort((a, b) => a.s0 - b.s0);
    const gaps = sorted
      .slice(1)
      .map((r, i) => r.s0 - sorted[i]!.s1)
      .filter((g) => g > 0.01);
    expect(gaps.length).toBeLessThanOrEqual(1);
    if (gaps[0]) expect(gaps[0]).toBeLessThan(10);
  });

  it('uses the creek water teal, no black, and banks no darker than the ground they lie in', () => {
    for (const r of d.ditches.filter((q) => q.part === 'water')) expect(r.color).toBe(0x5b8c92);
    for (const r of d.ditches.filter((q) => q.part === 'bank')) {
      expect(r.color).not.toBe(0);
      expect(r.shade).toBeGreaterThanOrEqual(0.88);
    }
  });

  it('leaves the farm lane clear: no ditch piece lies across the gate and its drive (a culvert carries the lane over)', () => {
    const lane = roadside.strips.find((s) => Math.abs(s.s - 4380) < 6 && s.side === 1)!;
    expect(lane).toBeDefined();
    for (const r of d.ditches) {
      const across = r.s1 > lane.s - lane.width / 2 && r.s0 < lane.s + lane.width / 2;
      expect(across, `ditch ${r.part} across the lane at ${r.s0}`).toBe(false);
    }
  });
});

describe('the growth layer: tufts and flowers drawn apart from the flat ground', () => {
  const input = { track, field, table, strips: roadside.strips, clear: avoid };
  const triangles = (b: MeshBuilder): number => b.build().getAttribute('position').count / 3;

  it('keeps tufts and flowers out of the flat ground mesh', () => {
    const d = plan(2800, 3050);
    const flat = new MeshBuilder();
    addDetail(flat, d, input);
    const bare = new MeshBuilder();
    addDetail(bare, { ...d, tufts: [], flowers: [] }, input);
    expect(triangles(flat)).toBe(triangles(bare));
  });

  it('draws every tuft and flower once in the pieces of a chunk, none twice', () => {
    const d = plan(2800, 3050);
    const whole = new MeshBuilder();
    addGrowth(whole, d.tufts, d.flowers, input);
    let sum = 0;
    for (const [a, b] of growthSpans(2800, 3050)) {
      const piece = new MeshBuilder();
      addGrowth(
        piece,
        d.tufts.filter((t) => t.s >= a && t.s < b),
        d.flowers.filter((f) => f.s >= a && f.s < b),
        input,
      );
      sum += triangles(piece);
    }
    expect(triangles(whole)).toBeGreaterThan(1000);
    expect(sum).toBe(triangles(whole));
  });

  it('cuts a chunk into equal pieces that meet end to end and cover it whole', () => {
    const spans = growthSpans(2800, 3050);
    expect(spans.length).toBe(GROWTH_PIECES);
    expect(spans[0]![0]).toBe(2800);
    expect(spans[spans.length - 1]![1]).toBe(3050);
    for (let i = 1; i < spans.length; i++) expect(spans[i]![0]).toBe(spans[i - 1]![1]);
  });

  it('is not drawn beyond a reach where a 0.3 m tuft is under a pixel', () => {
    expect(GROWTH_REACH).toBeGreaterThanOrEqual(100);
    expect(GROWTH_REACH).toBeLessThanOrEqual(300);
  });
});

describe('the ground detail in steps the bakery can stop between', () => {
  const input = { track, field, table, strips: roadside.strips, clear: avoid };

  it('fills the plan in many small steps that together make the plan in one piece', () => {
    // SHA-1 of the plan JSON as the one-piece planner made it (the version before the split).
    const oneShot: Record<number, string> = {
      300: '0687951b50dabdb27b3a4ad30b7b5cf5f6676f6e',
      2800: '059447487b91812f5af5fb68a6b3c2ba955de14c',
      4300: '896ecd816a453a29ec10a1ec398120b711899af4',
    };
    for (const [from, hash] of Object.entries(oneShot).map(([f, h]) => [Number(f), h] as const)) {
      const { plan, steps } = planDetailSteps(input, from, from + DETAIL_CHUNK);
      expect(steps.length).toBeGreaterThanOrEqual(10);
      expect(plan.tufts).toEqual([]);
      for (const step of steps) step();
      expect(createHash('sha1').update(JSON.stringify(plan)).digest('hex')).toBe(hash);
    }
  });

  it('lays the flat ground down in steps that make the same triangles in the same order', () => {
    const d = plan(4300, 4550);
    const whole = new MeshBuilder();
    addDetail(whole, d, input);
    const parts = new MeshBuilder();
    for (let k = 0; k < FLAT_STEPS; k++) addDetailStep(parts, d, input, k);
    const [a, b] = [whole.build(), parts.build()];
    expect(Array.from(b.getAttribute('position').array)).toEqual(
      Array.from(a.getAttribute('position').array),
    );
    expect(a.getAttribute('position').count).toBeGreaterThan(300);
    // No step carries the whole of it: the furrows are shared out.
    const biggest = Math.max(
      ...Array.from({ length: FLAT_STEPS }, (_, k) => {
        const one = new MeshBuilder();
        addDetailStep(one, d, input, k);
        return one.build().getAttribute('position').count;
      }),
    );
    expect(biggest).toBeLessThan(a.getAttribute('position').count * 0.5);
  });
});
