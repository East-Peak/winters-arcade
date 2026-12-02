import { Box3 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadTrack } from '../../track';
import { addFurniture, planFeedZone } from '../feedZone';
import { PERSON_SCALE } from '../personBody';
import { pieces } from '../../track/course';
import { withRunOut } from '../runout';
import { sceneryFor } from '../sceneryRecipes';
import { createTerrainField } from '../terrainField';
import { barrelLump, bottleLump, coolerLump, crateLump, tableLump, tentLump } from './feedKit';
import { PropBuilder } from './propKit';

const colors = [0xe8e4d6, 0x2f8fd8, 0xe0a812];
const make = (near: boolean) => ({
  tent: tentLump(0xc4271f, [0, 0, 0, 0], near),
  table: tableLump(0xc4271f, colors, near),
  cooler: coolerLump(0x2f6fb5, near),
  crate: crateLump(0x9a7b4f, colors, near),
  barrel: barrelLump(near),
});
const count = (l: { build(): { getIndex(): { count: number } | null } }): number =>
  l.build().getIndex()!.count / 3;

describe('the feed zone things', () => {
  const near = make(true);
  const far = make(false);

  it('are 200 to 900 triangles near, and a fraction of that far', () => {
    for (const [name, lump] of Object.entries(near)) {
      expect(count(lump), name).toBeGreaterThanOrEqual(200);
      expect(count(lump), name).toBeLessThanOrEqual(900);
      expect(count(far[name as keyof typeof far]), name).toBeLessThanOrEqual(count(lump) / 4);
    }
    expect(count(bottleLump(1, true))).toBeLessThanOrEqual(80);
  });

  it('stand on the ground: nothing below it, the lowest point at it', () => {
    for (const [name, lump] of Object.entries(near)) {
      const g = lump.build();
      g.computeBoundingBox();
      // The tablecloth hangs to 12 cm off the ground; everything else stands on it.
      expect(Math.abs(g.boundingBox!.min.y), name).toBeLessThan(name === 'table' ? 0.15 : 0.03);
    }
  });

  it('are the sizes of real things before the riders scale: a table 0.76 m, a tent 3 m wide and 3 m high', () => {
    const size = (l: { build(): { computeBoundingBox(): void; boundingBox: Box3 | null } }) => {
      const g = l.build();
      g.computeBoundingBox();
      return g.boundingBox!;
    };
    const table = size(near.table);
    // The cloth top is 0.76 m; the bottles stand on it.
    expect(table.max.y).toBeGreaterThan(0.9);
    expect(table.max.y).toBeLessThan(1.0);
    const tent = size(near.tent);
    expect(tent.max.y).toBeGreaterThan(3.0);
    expect(tent.max.y).toBeLessThan(3.3);
    expect(tent.max.x - tent.min.x).toBeGreaterThan(3.4);
  });
});

describe('the feed zone is drawn at the riders scale', () => {
  const track = withRunOut(loadTrack('winters'));
  const field = createTerrainField(track);
  const [feed] = pieces(track.course, 'feed');
  const plan = planFeedZone(track, field, sceneryFor(track.course), feed!.handUp);

  it('stands every tent, table, cooler, crate and barrel as a smooth object at the riders scale, with a far version', () => {
    const b = new PropBuilder();
    addFurniture(() => b, field, track, plan);
    expect(b.figures).toHaveLength(plan.tents.length + plan.things.length);
    for (const f of b.figures) {
      expect(f.scale).toBeCloseTo(PERSON_SCALE, 9);
      expect(f.far).toBeDefined();
      expect(f.far!.getIndex()!.count).toBeLessThan(f.geometry.getIndex()!.count);
    }
  });
});
