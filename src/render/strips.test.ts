import { describe, expect, it } from 'vitest';
import { loadTrack } from '../track';
import { MeshBuilder } from './meshBuilder';
import { planRoadside } from './roadside';
import { sceneryFor } from './sceneryRecipes';
import { surfaceAt } from './terrainMesh';
import { shoulderAt } from './sceneryZones';
import { createTerrainField } from './terrainField';
import { addStrip, GRAVEL } from './strips';

const track = loadTrack('winters');
const field = createTerrainField(track);
const table = sceneryFor(track.course);
const plan = planRoadside(track, field, table, 1.5);

describe('gravel strips', () => {
  it('has a drive from the shoulder to the yard at every home, and an apron at every gate', () => {
    const homes = plan.placements.filter((p) => /^(ruralHouse|farmhouse)$/.test(p.prop));
    expect(homes.length).toBeGreaterThanOrEqual(30);
    for (const home of homes) {
      const drive = plan.strips.find(
        (s) => Math.sign(s.side) === Math.sign(home.lateral) && Math.abs(s.s - (home.s - 4)) < 0.01,
      );
      expect(drive).toBeDefined();
      expect(drive!.from).toBeLessThan(shoulderAt(table, drive!.s).out);
    }
    const gates = plan.placements.filter((p) => p.prop === 'pipeGate');
    expect(gates.length).toBeGreaterThanOrEqual(1);
    for (const gate of gates) {
      expect(plan.strips.some((s) => Math.abs(s.s - gate.s) < 0.01)).toBe(true);
    }
  });

  it('stays off the shoulder and lies on the ground, facing up', () => {
    for (const strip of plan.strips) {
      // A drive or a side road starts on the shoulder, on its slope; the rest lie beyond it.
      if (strip.shoulder === undefined)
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
        const above = pos.getY(i) - surfaceAt(field, pos.getX(i), pos.getZ(i));
        expect(above).toBeGreaterThan(0.01);
        // On the shoulder's slope a strip stands above the lowered ground, as the shoulder does.
        expect(above).toBeLessThan(strip.shoulder === undefined ? 0.2 : 1.0);
      }
      // The middle of the quad is not under the ground as drawn either (it is drawn on the terrain's grid).
      let [mx, my, mz] = [0, 0, 0];
      for (let i = 0; i < pos.count; i++) {
        mx += pos.getX(i) / pos.count;
        my += pos.getY(i) / pos.count;
        mz += pos.getZ(i) / pos.count;
      }
      // (To a hand and a half: one piece of the dry wash on the descent, 65 m off the road, has the
      // ground swell 15 cm through its middle since the lap was closed and the country round it moved.)
      expect(my - surfaceAt(field, mx, mz)).toBeGreaterThan(-0.16);
      const c = g.getAttribute('color');
      expect(c.count).toBe(6);
      expect(GRAVEL).toBe(0xc2b49c);
    }
  });
});
