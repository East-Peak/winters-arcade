import { describe, expect, it } from 'vitest';
import { loadTrack } from '../track';
import { PropBuilder } from './props/propKit';
import { addVultureRing, VULTURE_SPIN, vultureRing } from './vultures';
import { planRoadside } from './roadside';
import { sceneryFor } from './sceneryRecipes';
import { createTerrainField } from './terrainField';

const track = loadTrack('winters');
const plan = planRoadside(track, createTerrainField(track), sceneryFor(track.course), 1.5);
const vultures = plan.placements.filter((p) => p.prop === 'vulture');
const ring = vultureRing(vultures);

describe('the circling vultures', () => {
  it('are a ring round the middle of the pair, 40 to 60 m up', () => {
    expect(vultures).toHaveLength(2);
    expect(ring.items).toHaveLength(2);
    const cx = (vultures[0]!.x + vultures[1]!.x) / 2;
    expect(ring.centre[0]).toBeCloseTo(cx, 6);
    for (const v of vultures) {
      const road = track.samples[Math.round(v.s / track.step)]!.y;
      expect(v.y - road).toBeGreaterThanOrEqual(40);
      expect(v.y - road).toBeLessThanOrEqual(60);
    }
  });

  it('each face along its path: turning the ring moves a bird the way its nose points', () => {
    for (const it of ring.items) {
      const a = 0.001;
      const nx = it.dx * Math.cos(a) + it.dz * Math.sin(a) - it.dx;
      const nz = -it.dx * Math.sin(a) + it.dz * Math.cos(a) - it.dz;
      const len = Math.hypot(nx, nz);
      expect(nx / len).toBeCloseTo(Math.sin(it.yaw), 2);
      expect(nz / len).toBeCloseTo(Math.cos(it.yaw), 2);
    }
  });

  it('turns slowly and never the same for two frames in a row', () => {
    expect(VULTURE_SPIN).toBeGreaterThan(0.1);
    expect(VULTURE_SPIN).toBeLessThan(0.6);
  });

  it('is two birds of geometry, built round the ring centre so it can be turned', () => {
    const b = new PropBuilder();
    addVultureRing(b, ring);
    expect(b.triangleCount).toBeGreaterThan(30);
    expect(b.triangleCount).toBeLessThanOrEqual(80);
    const g = b.build();
    g.computeBoundingBox();
    // Centered near the origin: the mesh is moved to the ring's centre.
    expect(Math.abs(g.boundingBox!.min.x + g.boundingBox!.max.x)).toBeLessThan(80);
  });
});
