import { describe, expect, it } from 'vitest';
import { loadTrack } from '../track';
import { pieces } from '../track/course';
import { ASPHALT_EDGE, roadReach } from './armMesh';
import {
  addFurniture,
  addHandlers,
  CANOPY_HALF,
  planFeedZone,
  TABLE_AT,
  TABLE_HALF_DEPTH,
  TENT_LEG_HALF,
} from './feedZone';
import { PropBuilder } from './props/propKit';
import { sceneryFor } from './sceneryRecipes';
import { toWorld } from '../track/query';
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
  it('has three tents with a table each; their front legs 2.5 to 3.5 m from the asphalt edge, the canopy clear of the lane', () => {
    expect(plan.tents).toHaveLength(3);
    expect(plan.things.filter((t) => t.kind === 'table')).toHaveLength(3);
    for (const tent of plan.tents) {
      const frontLegs = tent.lateral - TENT_LEG_HALF - ASPHALT_EDGE;
      expect(frontLegs).toBeGreaterThanOrEqual(2.5);
      expect(frontLegs).toBeLessThanOrEqual(3.5);
      expect(tent.lateral - CANOPY_HALF - ASPHALT_EDGE).toBeGreaterThan(1.5);
    }
    for (const t of plan.things.filter((t) => t.kind === 'table')) {
      expect(t.lateral - ASPHALT_EDGE).toBeGreaterThan(1.5);
      expect(t.lateral - ASPHALT_EDGE).toBeLessThan(3);
    }
  });

  it("stands every tent leg on the ground as drawn (or the shoulder's slope), at all four corners, under a level canopy", () => {
    for (const tent of plan.tents) {
      expect(tent.legs).toHaveLength(4);
      for (const leg of tent.legs) {
        expect(leg.ground).toBeGreaterThanOrEqual(surfaceAt(field, leg.x, leg.z) - 1e-6);
        expect(leg.top - leg.ground).toBeGreaterThanOrEqual(2.4 - 1e-6);
        expect(leg.top).toBe(tent.top);
      }
    }
  });

  it('puts four handlers on the shoulder at the lane, feet out beyond the asphalt edge as far as the wider body needs, 8 m apart, arm and bottle not over the asphalt', () => {
    expect(plan.handlers).toHaveLength(4);
    for (const h of plan.handlers) {
      // Far enough out for the wider body: the reaching arm and bottle stop at the asphalt edge.
      expect(h.lateral - ASPHALT_EDGE).toBeGreaterThanOrEqual(0.6 - 1e-9);
      // Standing on the shoulder: its height is the shoulder's slope or the ground, whichever is higher.
      const p = toWorld(track, h.s, h.lateral);
      expect(h.y).toBeGreaterThanOrEqual(surfaceAt(field, p.x, p.z) - 1e-6);
    }
    const along = plan.handlers.map((h) => h.s);
    for (let i = 1; i < along.length; i++) expect(along[i]! - along[i - 1]!).toBeCloseTo(8, 6);
    const vertices = verticesOf((b) => addHandlers(() => b, field, track, plan));
    for (const v of vertices)
      expect(roadReach(track, v.x, v.z).distance).toBeGreaterThan(ASPHALT_EDGE - 0.02);
    // The arm and bottle do reach toward the lane: within a hand of the asphalt edge.
    const nearest = Math.min(...vertices.map((v) => roadReach(track, v.x, v.z).distance));
    expect(nearest).toBeLessThan(ASPHALT_EDGE + 0.15);
    // And the body stays in front of the tables: the people are not inside the furniture.
    const farthest = Math.max(...vertices.map((v) => roadReach(track, v.x, v.z).distance));
    expect(farthest).toBeLessThanOrEqual(TABLE_AT - TABLE_HALF_DEPTH + 1e-6);
  });

  it('keeps all the furniture, bottles and tents off the asphalt, a metre and a half from its edge at least', () => {
    const vertices = verticesOf((b) => addFurniture(() => b, field, track, plan));
    for (const v of vertices) {
      const near = roadReach(track, v.x, v.z);
      expect(near.distance, `at ${Math.round(near.s)}`).toBeGreaterThanOrEqual(ASPHALT_EDGE + 1.5);
    }
  });

  it('costs a few thousand triangles: the whole dressed zone (tents, tables, bottles, crates, coolers, litter, handlers)', () => {
    const b = new PropBuilder();
    addFurniture(() => b, field, track, plan);
    const furniture = b.triangleCount;
    const h = new PropBuilder();
    addHandlers(() => h, field, track, plan);
    expect(furniture + h.triangleCount).toBeLessThan(12000);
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
