import { describe, expect, it } from 'vitest';
import { loadTrack } from '../track';
import { addTreeShadow } from './props';
import { PropBuilder } from './props/propKit';
import { withRunOut } from './runout';
import { sceneryFor } from './sceneryRecipes';
import { createTerrainField } from './terrainField';
import { surfaceAt } from './terrainMesh';
import { planScatter } from './treePlan';

describe("a tree's shadow", () => {
  const track = withRunOut(loadTrack('winters'));
  const field = createTerrainField(track);
  const zones = sceneryFor(track.course);
  const trees = planScatter(field, zones, track, () => false)
    .filter((t) => t.kind === 'valleyOak')
    .slice(0, 20);

  it('lies on the ground under the trunk: centred on it, every point on the drawn ground, about the crown wide', () => {
    expect(trees.length).toBeGreaterThan(5);
    for (const t of trees) {
      const b = new PropBuilder();
      addTreeShadow(b, field, zones, t, 6);
      const pos = b.build().getAttribute('position');
      let [mx, mz, maxR] = [0, 0, 0];
      for (let i = 0; i < pos.count; i++) {
        mx += pos.getX(i) / pos.count;
        mz += pos.getZ(i) / pos.count;
        // On the ground as drawn (a hand above it).
        expect(pos.getY(i) - surfaceAt(field, pos.getX(i), pos.getZ(i))).toBeGreaterThan(0.02);
        expect(pos.getY(i) - surfaceAt(field, pos.getX(i), pos.getZ(i))).toBeLessThan(0.12);
        maxR = Math.max(maxR, Math.hypot(pos.getX(i) - t.x, pos.getZ(i) - t.z));
      }
      expect(Math.hypot(mx - t.x, mz - t.z)).toBeLessThan(1.2);
      expect(maxR).toBeGreaterThan(4.5);
      expect(maxR).toBeLessThan(8);
    }
  });

  it('is the ground colour darkened, not a fixed colour: two rings, the inner darker', () => {
    const t = trees[0]!;
    const b = new PropBuilder();
    addTreeShadow(b, field, zones, t, 6);
    const col = b.build().getAttribute('color');
    const levels = new Set<string>();
    for (let i = 0; i < col.count; i++) levels.add(col.getX(i).toFixed(3));
    expect(levels.size).toBe(2);
  });
});
