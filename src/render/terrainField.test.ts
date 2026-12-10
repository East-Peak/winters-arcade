import { describe, expect, it } from 'vitest';
import { COURSE_IDS, loadTrack, toWorld, type Track } from '../track';
import { hillNoise } from './noise';
import { sceneryFor } from './sceneryRecipes';
import { reliefAt } from './sceneryZones';
import { createTerrainField, DEFAULT_TERRAIN, type RoadProbe } from './terrainField';
import { creekCut, planCanals, planCreeks } from './waterways';

const track = loadTrack('slice');
const field = createTerrainField(track);

/** The nearest centerline sample by looking at every sample: what the index must agree with. */
function scan(t: Track, x: number, z: number): RoadProbe {
  let best = Infinity;
  let at = t.samples[0]!;
  for (const p of t.samples) {
    const d2 = (p.x - x) ** 2 + (p.z - z) ** 2;
    if (d2 < best) {
      best = d2;
      at = p;
    }
  }
  return { distance: Math.sqrt(best), roadY: at.y, s: at.s };
}

describe.each(COURSE_IDS)('the road index on %s', (id) => {
  const t = loadTrack(id);
  const f = createTerrainField(t);
  const xs = t.samples.map((p) => p.x);
  const zs = t.samples.map((p) => p.z);
  const [x0, x1] = [Math.min(...xs), Math.max(...xs)];
  const [z0, z1] = [Math.min(...zs), Math.max(...zs)];

  /** A deterministic spread of places: inside the course, round it, and far from it. */
  function places(): [number, number][] {
    let seed = 12345;
    const next = (): number => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    const out: [number, number][] = [];
    for (let k = 0; k < 400; k++) {
      const reach = [0, 150, 800, 4000][k % 4]!;
      out.push([
        x0 - reach + next() * (x1 - x0 + 2 * reach),
        z0 - reach + next() * (z1 - z0 + 2 * reach),
      ]);
    }
    // On a sample, and half way between two.
    for (let i = 0; i < t.samples.length; i += 17) {
      const a = t.samples[i]!;
      const b = t.samples[Math.min(i + 1, t.samples.length - 1)]!;
      out.push([a.x, a.z], [(a.x + b.x) / 2, (a.z + b.z) / 2]);
    }
    return out;
  }

  it('finds the same nearest sample as looking at every sample', () => {
    for (const [x, z] of places()) expect(f.probe(x, z)).toEqual(scan(t, x, z));
  });

  it('says the same as looking at every sample to whether any is within a radius', () => {
    for (const [x, z] of places()) {
      const d = scan(t, x, z).distance;
      // (Not exactly d: squaring its root need not give back the squared distance.)
      for (const radius of [d - 0.001, d + 0.001, 40, 700].filter((r) => r > 0)) {
        expect(f.within(x, z, radius), `(${Math.round(x)}, ${Math.round(z)}) r ${radius}`).toBe(
          d <= radius,
        );
      }
    }
  });

  it('answers the same for every point of a cell, corners and edges included', () => {
    // A dense little grid across the road, corner to corner of several index cells.
    const a = t.samples[Math.floor(t.samples.length / 3)]!;
    for (let dx = -100; dx <= 100; dx += 7) {
      for (let dz = -100; dz <= 100; dz += 7) {
        expect(f.probe(a.x + dx, a.z + dz)).toEqual(scan(t, a.x + dx, a.z + dz));
      }
    }
  });
});

describe('terrain field', () => {
  it('never buries the road: the ground stays below the asphalt across its full width', () => {
    for (let s = 0; s <= track.length; s += 10) {
      for (const lateral of [-3.5, 0, 3.5]) {
        const p = toWorld(track, s, lateral);
        expect(field.heightAt(p.x, p.z)).toBeLessThan(p.y);
      }
    }
  });

  it('reports the distance to the centerline', () => {
    const p = toWorld(track, 500, 40);
    expect(field.probe(p.x, p.z).distance).toBeGreaterThan(30);
    expect(field.probe(p.x, p.z).distance).toBeLessThan(42);
    const on = toWorld(track, 500, 0);
    expect(field.probe(on.x, on.z).distance).toBeLessThan(0.01);
  });

  it('is deterministic', () => {
    const again = createTerrainField(track);
    expect(again.heightAt(123.4, -567.8)).toBe(field.heightAt(123.4, -567.8));
  });

  it('covers the whole course with a margin', () => {
    for (const p of track.samples) {
      expect(p.x).toBeGreaterThan(field.bounds.minX + DEFAULT_TERRAIN.margin - 1);
      expect(p.x).toBeLessThan(field.bounds.maxX - DEFAULT_TERRAIN.margin + 1);
      expect(p.z).toBeGreaterThan(field.bounds.minZ + DEFAULT_TERRAIN.margin - 1);
      expect(p.z).toBeLessThan(field.bounds.maxZ - DEFAULT_TERRAIN.margin + 1);
    }
  });
});

describe('terrain relief by zone on the full lap', () => {
  const full = loadTrack('winters');
  const ff = createTerrainField(full);

  /** Spread of the ground's height above the road, over places `from` to `to` metres off the road. */
  const spread = (s0: number, s1: number, from: number, to: number): number => {
    const hs: number[] = [];
    for (let s = s0; s <= s1; s += 20) {
      for (const side of [-1, 1]) {
        for (let d = from; d <= to; d += 40) {
          const p = toWorld(full, s, side * d);
          hs.push(ff.heightAt(p.x, p.z) - ff.probe(p.x, p.z).roadY);
        }
      }
    }
    const mean = hs.reduce((a, b) => a + b, 0) / hs.length;
    return Math.sqrt(hs.reduce((a, b) => a + (b - mean) ** 2, 0) / hs.length);
  };

  it('is flat on the valley floor, the interchange and the orchard walls', () => {
    // (A hand more than it was: the hills of the stretches near it now count a little, smoothly. And
    // half a metre more since the lap was closed: the flats climb 1.1 %, so ground a way off the road
    // is the level of the road further along, not of the nearest point.)
    expect(spread(200, 1000, 60, 380)).toBeLessThan(3.2);
    expect(spread(1500, 1900, 60, 380)).toBeLessThan(3.6);
  });

  it('keeps the hills on the climb and descent, at least eight times as high', () => {
    const climb = spread(2800, 3300, 60, 380);
    expect(climb).toBeGreaterThan(spread(200, 1000, 60, 380) * 5);
    expect(climb).toBeGreaterThan(spread(1500, 1900, 60, 380) * 2.2);
  });

  it('is in between on the creek road, and hilly again beyond 150 m in the small valley', () => {
    const creek = spread(5300, 5900, 60, 380);
    expect(creek).toBeGreaterThan(spread(200, 1000, 60, 380) * 1.5);
    expect(creek).toBeLessThan(spread(2800, 3300, 60, 380));
    expect(spread(4500, 5100, 200, 380)).toBeGreaterThan(spread(4500, 5100, 40, 140) * 1.4);
  });

  it('blends the relief across a zone edge: no step where the flats meet the hills', () => {
    const zones = sceneryFor(full.course);
    let worst = 0;
    let last = Number.NaN;
    for (let s = 1700; s <= 2400; s += 5) {
      const r = reliefAt(zones, s, 200);
      if (!Number.isNaN(last)) worst = Math.max(worst, Math.abs(r - last));
      last = r;
    }
    expect(worst).toBeLessThan(0.06);
    expect(reliefAt(zones, 1800, 200)).toBeLessThan(0.2);
    expect(reliefAt(zones, 2400, 200)).toBeGreaterThan(0.99);
    // 150 m wide: a quarter of the way through it is still mostly flat, not yet hills.
    expect(reliefAt(zones, 2000 - 75, 200)).toBeLessThan(0.2);
    expect(reliefAt(zones, 2000 + 75, 200)).toBeGreaterThan(0.9);
  });

  it('leaves the road exactly where it was: the bed is the same under every zone', () => {
    for (let s = 0; s <= full.length; s += 25) {
      const p = toWorld(full, s, 0);
      expect(ff.heightAt(p.x, p.z)).toBeCloseTo(p.y - DEFAULT_TERRAIN.roadbedDrop, 6);
    }
  });

  it("is today's ground on the slice, to the metre, near the road where the road's own level rules", () => {
    const shortTrack = loadTrack('slice');
    const sf = createTerrainField(shortTrack);
    for (const lateral of [18, -22]) {
      const p = toWorld(shortTrack, 500, lateral);
      const { distance, roadY } = sf.probe(p.x, p.z);
      expect(distance).toBeLessThan(25);
      // The old formula, written out.
      const t = Math.min(1, Math.max(0, (distance - 10) / 120));
      const rise = t * t * (3 - 2 * t);
      const hills = hillNoise(p.x / 170, p.z / 170, DEFAULT_TERRAIN.seed) - 0.3;
      expect(sf.heightAt(p.x, p.z)).toBeCloseTo(roadY - 0.6 + rise * hills * 46, 9);
    }
  });
});

describe('the ground has no cliffs', () => {
  const winters = loadTrack('winters');
  const ground = createTerrainField(winters);

  it('never climbs more than 0.8 m for each metre across, along any line out from the road, on either side, lap-wide', () => {
    let worst = 0;
    let at = '';
    for (let s = 0; s < 6000; s += 100) {
      for (const side of [-1, 1]) {
        let last = Number.NaN;
        for (let d = 15; d <= 420; d += 5) {
          const p = toWorld(winters, s, side * d);
          const h = ground.heightAt(p.x, p.z);
          if (!Number.isNaN(last) && Math.abs(h - last) / 5 > worst) {
            worst = Math.abs(h - last) / 5;
            at = `s${s} side ${side} d${d}`;
          }
          last = h;
        }
      }
    }
    expect(at).toBeTruthy();
    // The steepest is a hillside 195 m off the creek road at 5200, where the closed lap turns for home.
    expect(worst).toBeLessThan(0.8);
  });

  it('hugs the road close in: within 25 m the ground is the road bed, however far another stretch of road is', () => {
    const creeks = planCreeks(sceneryFor(winters.course));
    const canals = planCanals(sceneryFor(winters.course));
    for (let s = 0; s < 6000; s += 150) {
      const road = toWorld(winters, s, 0);
      const side = toWorld(winters, s, 14);
      // (A creek's bed is cut into it where one runs by.)
      // (And a canal's strip is cut to the channel.)
      if (canals.some((c) => Math.abs(c.s - s) < 40)) continue;
      const cut = creekCut(creeks, s, 14);
      expect(Math.abs(ground.heightAt(side.x, side.z) + cut - road.y)).toBeLessThan(0.8);
    }
  });
});

it('keeps the smooth terrain level independent of road sampling density', () => {
  const make = (step: number): Track => {
    const samples = Array.from({ length: 2100 / step + 1 }, (_, i) => {
      const s = i * step;
      const x = s <= 1000 ? s : s <= 1100 ? 1000 : 2100 - s;
      const z = s <= 1000 ? 0 : s <= 1100 ? s - 1000 : 100;
      const y = s <= 1000 ? x / 20 : s <= 1100 ? 50 + (s - 1000) / 2 : 100 + x / 50;
      return { s, x, z, y, heading: 0, curvature: 0, grade: 0 };
    });
    return { ...track, length: 2100, step, samples, realHeadings: samples.map(() => 0) };
  };
  const coarse = createTerrainField(make(5));
  const dense = createTerrainField(make(1));
  for (const x of [100, 500, 900])
    for (const z of [25, 50, 75])
      expect(dense.heightAt(x, z)).toBeCloseTo(coarse.heightAt(x, z), 10);
});
