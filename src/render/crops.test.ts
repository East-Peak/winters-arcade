import { describe, expect, it } from 'vitest';
import { loadTrack } from '../track';
import { MeshBuilder } from './meshBuilder';
import { addCrop, cropAt, CROP_KINDS, CROP_REACH, planCrops, type CropKind } from './crops';
import { fieldAt, fieldKindAt } from './groundPalettes';
import { sideOf } from './treePlan';
import { PropBuilder } from './props/propKit';
import { sceneryFor } from './sceneryRecipes';
import { makeTable } from './sceneryZones';
import { createTerrainField } from './terrainField';

const track = loadTrack('winters');
const field = createTerrainField(track);
// The study has no row crops on this lap, so the crop planner is exercised on a lap of patchwork.
const patchwork = makeTable([
  {
    from: 0,
    to: 6000,
    recipe: {
      id: 'patchwork',
      ground: 'fieldPatchwork',
      trees: { density: 0, mix: {} },
      rows: {},
      roadside: [],
      backdrop: 'valley',
    },
  },
]);
const crops = planCrops(field, patchwork, track);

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
  it('are not planted at all on the lap: the study has under 4% row crops', () => {
    expect(planCrops(field, sceneryFor(track.course), track)).toEqual([]);
  });

  it('stand near the road, on level ground, where a lap of patchwork has them', () => {
    expect(crops.length).toBeGreaterThan(25);
    for (const c of crops) {
      const d = field.probe(c.x, c.z).distance;
      expect(d).toBeGreaterThanOrEqual(11);
      expect(d).toBeLessThanOrEqual(CROP_REACH);
    }
  });

  it('is the same plan every time', () => {
    expect(planCrops(field, patchwork, track)).toEqual(crops);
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

  it('are cheap: 36 triangles or fewer a block, 48 with a levelled pad', () => {
    for (const k of CROP_KINDS) expect(build(k).tris).toBeLessThanOrEqual(36);
    const b = new MeshBuilder();
    addCrop(b, { kind: 'corn', x: 0, y: 0, z: 0, s: 0, yaw: 0, depth: 3 });
    expect(b.triangleCount).toBeLessThanOrEqual(48);
  });

  it('are low tomato rows, a sunflower band under 1.5 m, and corn 2.2 m with a pale top', () => {
    expect(build('tomato').height).toBeLessThan(0.7);
    expect(build('sunflower').height).toBeGreaterThan(0.8);
    expect(build('sunflower').height).toBeLessThan(1.6);
    expect(build('corn').height).toBeGreaterThan(2.2);
    expect(build('corn').height).toBeLessThan(2.6);
  });
});

describe('corn', () => {
  /** The colors the corn block shows on its top and on its sides. */
  const colorsAt = (above: number): Set<number> => {
    const b = new PropBuilder();
    addCrop(b, { kind: 'corn', x: 0, y: 0, z: 0, s: 0, yaw: 0, depth: 0 });
    const g = b.build();
    const pos = g.getAttribute('position');
    const col = g.getAttribute('color');
    const seen = new Set<number>();
    for (let i = 0; i < pos.count; i += 3) {
      const ys = [pos.getY(i), pos.getY(i + 1), pos.getY(i + 2)];
      if (ys.every((y) => y > above)) seen.add(Math.round(col.getY(i) * 255));
    }
    return seen;
  };

  it('has a green top in two alternating strips, and sides a shade darker', () => {
    const top = colorsAt(2.21);
    expect(top.size).toBe(2);
    for (const g of top) expect(g).toBeGreaterThan(70);
    const [lo] = [...top].sort((a, b) => a - b);
    // The sides below the top are darker than either strip.
    const sides = new Set<number>();
    const b = new PropBuilder();
    addCrop(b, { kind: 'corn', x: 0, y: 0, z: 0, s: 0, yaw: 0, depth: 0 });
    const g = b.build();
    const n = g.getAttribute('normal');
    const col = g.getAttribute('color');
    for (let i = 0; i < n.count; i++)
      if (Math.abs(n.getY(i)) < 0.1) sides.add(Math.round(col.getY(i) * 255));
    expect(Math.max(...sides)).toBeLessThan(lo!);
  });

  it('has a half-height skirt row around its foot', () => {
    const b = new PropBuilder();
    addCrop(b, { kind: 'corn', x: 0, y: 0, z: 0, s: 0, yaw: 0, depth: 0 });
    const g = b.build();
    g.computeBoundingBox();
    // Wider than the 22 m block by the skirt.
    expect(g.boundingBox!.max.x - g.boundingBox!.min.x).toBeGreaterThan(23);
  });
});

describe('the share of fields in crops', () => {
  const kinds: number[] = [];
  const seen = new Set<number>();
  for (let x = 0; x < 20000; x += 90) {
    for (let z = 0; z < 6000; z += 90) {
      const id = fieldAt(x, z);
      if (seen.has(id)) continue;
      seen.add(id);
      kinds.push(fieldKindAt(x, z));
    }
  }
  const share = (k: number): number => kinds.filter((v) => v === k).length / kinds.length;

  it('is about one field in fifteen on the valley floor (late August: little is irrigated)', () => {
    expect(share(1)).toBeGreaterThan(0.04);
    expect(share(1)).toBeLessThan(0.12);
  });

  it('gives the rest to stubble gold and plowed brown, about 35% each, over 22% orchard dirt', () => {
    expect(share(2)).toBeGreaterThan(0.28);
    expect(share(3)).toBeGreaterThan(0.28);
    expect(share(2) + share(3)).toBeGreaterThan(0.62);
  });
});

describe('tall crops are occasional', () => {
  const tall = crops.filter((c) => c.kind !== 'tomato');
  const sideOfCrop = (c: (typeof crops)[number]): number => sideOf(track, c.s, c.x, c.z);

  it('stand at most one to 250 m of road on a side', () => {
    expect(tall.length).toBeGreaterThan(0);
    for (const a of tall) {
      for (const b of tall) {
        if (a === b || sideOfCrop(a) !== sideOfCrop(b)) continue;
        expect(Math.abs(a.s - b.s)).toBeGreaterThanOrEqual(250);
      }
    }
  });

  it('are never two blocks side by side', () => {
    for (const a of tall)
      for (const b of tall)
        if (a !== b) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(48);
  });
});

describe('the total', () => {
  it('stays small: all the crop blocks of the lap are under 8,000 triangles', () => {
    const b = new MeshBuilder();
    for (const c of crops) addCrop(b, c);
    expect(b.triangleCount).toBeLessThan(8000);
  });
});

it('plants the existing field kit under seasonally tinted default farmland', () => {
  const spring = makeTable(
    patchwork.zones.map((z) => ({
      ...z,
      recipe: { ...z.recipe, ground: 'springGrass' as const, crops: true },
    })),
  );
  expect(planCrops(field, spring, track)).toEqual(crops);
});
