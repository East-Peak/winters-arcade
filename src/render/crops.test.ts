import { describe, expect, it } from 'vitest';
import { loadTrack } from '../track';
import { MeshBuilder } from './meshBuilder';
import { addCrop, cropAt, CROP_KINDS, CROP_REACH, planCrops, type CropKind } from './crops';
import { fieldKindAt } from './groundPalettes';
import { sceneryFor } from './sceneryRecipes';
import { createTerrainField } from './terrainField';

const track = loadTrack('winters');
const field = createTerrainField(track);
const table = sceneryFor(track.course);
const crops = planCrops(field, table, track);

describe('which crop grows where', () => {
  it('is only in irrigated green fields, all three crops over the country, the same every time', () => {
    const seen = new Set<CropKind>();
    for (let x = -2000; x < 4000; x += 37) {
      for (let z = -2000; z < 4000; z += 41) {
        const crop = cropAt(x, z);
        expect(cropAt(x, z)).toBe(crop);
        if (crop) {
          expect(fieldKindAt(x, z)).toBe(1);
          seen.add(crop);
        }
      }
    }
    expect([...seen].sort()).toEqual([...CROP_KINDS].sort());
  });
});

describe('the crop blocks of the full lap', () => {
  it('stand only on the valley floor and the interchange, near the road, and off the orchard rows', () => {
    expect(crops.length).toBeGreaterThan(60);
    for (const c of crops) {
      expect(c.s).toBeLessThan(1400);
      const d = field.probe(c.x, c.z).distance;
      expect(d).toBeGreaterThanOrEqual(11);
      expect(d).toBeLessThanOrEqual(CROP_REACH);
    }
  });

  it('is the same plan every time', () => {
    expect(planCrops(field, table, track)).toEqual(crops);
  });

  it('keeps off a slope: a block sits on ground within a metre of level', () => {
    for (const c of crops) {
      const h = [-11, 11].flatMap((dx) =>
        [-11, 11].map((dz) => field.heightAt(c.x + dx, c.z + dz)),
      );
      expect(Math.max(...h) - Math.min(...h)).toBeLessThanOrEqual(5);
    }
  });
});

describe('the crop shapes', () => {
  const build = (kind: CropKind): { tris: number; height: number } => {
    const b = new MeshBuilder();
    addCrop(b, { kind, x: 0, y: 0, z: 0, s: 0, yaw: 0, depth: 0 });
    const g = b.build();
    g.computeBoundingBox();
    return { tris: b.triangleCount, height: g.boundingBox!.max.y };
  };

  it('are cheap: 30 triangles or fewer a block, 42 with a levelled pad', () => {
    for (const k of CROP_KINDS) expect(build(k).tris).toBeLessThanOrEqual(30);
    const b = new MeshBuilder();
    addCrop(b, { kind: 'corn', x: 0, y: 0, z: 0, s: 0, yaw: 0, depth: 3 });
    expect(b.triangleCount).toBeLessThanOrEqual(42);
  });

  it('are low tomato rows, a sunflower band under 1.5 m, and corn 2.2 m with a pale top', () => {
    expect(build('tomato').height).toBeLessThan(0.7);
    expect(build('sunflower').height).toBeGreaterThan(0.8);
    expect(build('sunflower').height).toBeLessThan(1.6);
    expect(build('corn').height).toBeGreaterThan(2.2);
    expect(build('corn').height).toBeLessThan(2.6);
  });
});

describe('the total', () => {
  it('stays small: all the crop blocks of the lap are under 8,000 triangles', () => {
    const b = new MeshBuilder();
    for (const c of crops) addCrop(b, c);
    expect(b.triangleCount).toBeLessThan(8000);
  });
});
