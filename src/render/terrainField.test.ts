import { describe, expect, it } from 'vitest';
import { COURSE_IDS, loadTrack, toWorld, type Track } from '../track';
import { createTerrainField, DEFAULT_TERRAIN, type RoadProbe } from './terrainField';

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
