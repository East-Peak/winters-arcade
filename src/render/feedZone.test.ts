import { describe, expect, it } from 'vitest';
import { loadTrack } from '../track';
import { pieces } from '../track/course';
import { ASPHALT_EDGE, roadReach } from './armMesh';
import { addFurniture, addHandlers, CANOPY_HALF, planFeedZone } from './feedZone';
import { PropBuilder } from './props/propKit';
import { sceneryFor } from './sceneryRecipes';
import { shoulderAt } from './sceneryZones';
import { createTerrainField } from './terrainField';
import { surfaceAt } from './terrainMesh';
import { withRunOut } from './runout';

const track = withRunOut(loadTrack('winters'));
const field = createTerrainField(track);
const table = sceneryFor(track.course);
const [feed] = pieces(track.course, 'feed');
const plan = planFeedZone(track, field, table, feed!.handUp);

const verticesOf = (draw: (b: PropBuilder) => void): { x: number; y: number; z: number }[] => {
  const b = new PropBuilder();
  draw(b);
  const pos = b.build().getAttribute('position');
  return Array.from({ length: pos.count }, (_, i) => ({
    x: pos.getX(i),
    y: pos.getY(i),
    z: pos.getZ(i),
  }));
};

describe('the feed zone, dressed', () => {
  it('has three tents with a table each, set back so no canopy overhangs the shoulder', () => {
    expect(plan.tents).toHaveLength(3);
    expect(plan.things.filter((t) => t.kind === 'table')).toHaveLength(3);
    for (const tent of plan.tents) {
      const out = shoulderAt(table, tent.s).out;
      expect(tent.lateral - CANOPY_HALF).toBeGreaterThan(out + 0.5);
    }
  });

  it('stands every tent leg on the ground as drawn, at all four corners, under a level canopy', () => {
    for (const tent of plan.tents) {
      expect(tent.legs).toHaveLength(4);
      for (const leg of tent.legs) {
        expect(Math.abs(leg.ground - surfaceAt(field, leg.x, leg.z))).toBeLessThan(1e-6);
        expect(leg.top - leg.ground).toBeGreaterThanOrEqual(2.4 - 1e-6);
        expect(leg.top).toBe(tent.top);
      }
    }
  });

  it("puts three or four handlers at the lane's edge, outside the shoulder, the arm and bottle outside the asphalt", () => {
    expect(plan.handlers.length).toBeGreaterThanOrEqual(3);
    expect(plan.handlers.length).toBeLessThanOrEqual(4);
    for (const h of plan.handlers) {
      expect(h.lateral).toBeGreaterThan(shoulderAt(table, h.s).out + 1);
    }
    const vertices = verticesOf((b) => addHandlers(() => b, field, track, plan));
    // The outstretched arm and the bottle reach toward the road: none of it on the asphalt, nor near it.
    for (const v of vertices)
      expect(roadReach(track, v.x, v.z).distance).toBeGreaterThan(ASPHALT_EDGE + 0.3);
    const nearest = Math.min(...vertices.map((v) => roadReach(track, v.x, v.z).distance));
    // ...and it does reach out over the shoulder toward the road.
    expect(nearest).toBeLessThan(shoulderAt(table, feed!.handUp).out + 1);
  });

  it('keeps all the furniture, bottles and tents outside the shoulder', () => {
    const vertices = verticesOf((b) => addFurniture(() => b, field, track, plan));
    for (const v of vertices) {
      const near = roadReach(track, v.x, v.z);
      expect(near.distance, `at ${Math.round(near.s)}`).toBeGreaterThanOrEqual(
        shoulderAt(table, near.s).out + 0.3,
      );
    }
  });

  it('costs a few thousand triangles: the whole dressed zone (tents, tables, bottles, crates, coolers, litter, handlers)', () => {
    const b = new PropBuilder();
    addFurniture(() => b, field, track, plan);
    const furniture = b.triangleCount;
    const h = new PropBuilder();
    addHandlers(() => h, field, track, plan);
    expect(furniture + h.triangleCount).toBeLessThan(3500);
    expect(h.triangleCount).toBeGreaterThan(plan.handlers.length * 200);
  });

  it('scatters bottles on the dirt past the zone, outside the shoulder', () => {
    expect(plan.litter.length).toBeGreaterThanOrEqual(5);
    for (const l of plan.litter) {
      expect(l.s).toBeGreaterThan(feed!.handUp + 40);
      expect(l.lateral).toBeGreaterThan(shoulderAt(table, l.s).out);
    }
  });
});
