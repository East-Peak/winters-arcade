import { describe, expect, it } from 'vitest';
import { loadSliceTrack, toWorld } from '../track';
import { createTerrainField, DEFAULT_TERRAIN } from './terrainField';

const track = loadSliceTrack();
const field = createTerrainField(track);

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
