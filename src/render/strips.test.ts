import { describe, expect, it } from 'vitest';
import { loadTrack } from '../track';
import { MeshBuilder } from './meshBuilder';
import { planRoadside } from './roadside';
import { sceneryFor } from './sceneryRecipes';
import { shoulderAt } from './sceneryZones';
import { createTerrainField } from './terrainField';
import { addStrip, GRAVEL } from './strips';

const track = loadTrack('winters');
const field = createTerrainField(track);
const table = sceneryFor(track.course);
const plan = planRoadside(track, field, table, 1.5);

describe('gravel strips', () => {
  it('has a drive from the shoulder to the yard at every farmstead, and an apron at every gate', () => {
    const barns = plan.placements.filter((p) => p.prop.startsWith('barn:') && p.s < 1100);
    expect(barns.length).toBeGreaterThanOrEqual(3);
    for (const barn of barns) {
      const drive = plan.strips.find(
        (s) => Math.sign(s.side) === Math.sign(barn.lateral) && Math.abs(s.s - (barn.s - 6)) < 0.01,
      );
      expect(drive).toBeDefined();
      expect(drive!.from).toBeCloseTo(shoulderAt(table, drive!.s).out, 6);
      expect(drive!.to).toBeGreaterThan(Math.abs(barn.lateral) - 12);
      expect(drive!.to).toBeLessThan(Math.abs(barn.lateral));
    }
    const gates = plan.placements.filter((p) => p.prop === 'pipeGate');
    expect(gates.length).toBeGreaterThanOrEqual(4);
    for (const gate of gates) {
      expect(plan.strips.some((s) => Math.abs(s.s - gate.s) < 0.01)).toBe(true);
    }
  });

  it('stays off the shoulder and lies on the ground, facing up', () => {
    for (const strip of plan.strips) {
      expect(strip.from).toBeGreaterThanOrEqual(shoulderAt(table, strip.s).out - 1e-6);
      expect(strip.to).toBeGreaterThan(strip.from);
      const b = new MeshBuilder();
      addStrip(b, field, track, strip);
      expect(b.triangleCount).toBe(2);
      const g = b.build();
      const n = g.getAttribute('normal');
      for (let i = 0; i < n.count; i++) expect(n.getY(i)).toBeGreaterThan(0.5);
      const pos = g.getAttribute('position');
      for (let i = 0; i < pos.count; i++) {
        const above = pos.getY(i) - field.heightAt(pos.getX(i), pos.getZ(i));
        expect(above).toBeGreaterThan(0.01);
        expect(above).toBeLessThan(0.2);
      }
      const c = g.getAttribute('color');
      expect(c.count).toBe(6);
      expect(GRAVEL).toBe(0xc2b49c);
    }
  });
});
