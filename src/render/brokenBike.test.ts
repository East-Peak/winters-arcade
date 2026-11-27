import { describe, expect, it } from 'vitest';
import { GAME } from '../game/config';
import { loadTrack } from '../track/courses';
import { pieces } from '../track/course';
import { sampleAt } from '../track/query';
import { BROKEN_BIKE_KIT, BROKEN_BIKE_LATERAL, addBrokenBike, brokenBikeSpot } from './brokenBike';
import { MeshBuilder } from './meshBuilder';
import { KITS } from './palette';
import type { TerrainField } from './terrainField';

const flat = { heightAt: () => 0 } as unknown as TerrainField;

describe.each(['slice', 'winters'] as const)('the broken bike on %s', (id) => {
  const track = loadTrack(id);
  const spot = brokenBikeSpot(track);

  it('stands on the outside of the hardest left bend of the descent', () => {
    expect(spot).not.toBeNull();
    const here = spot!;
    expect(here.curvature).toBeLessThan(0);
    expect(sampleAt(track, here.s).curvature).toBe(here.curvature);
    // On the descent: after the summit, inside the stretch the bales line.
    const summit = pieces(track.course, 'kom')[0]!.at;
    const rows = pieces(track.course, 'bales');
    const lastBale = Math.max(...rows.map((r) => r.to));
    expect(here.s).toBeGreaterThan(summit);
    expect(rows.some((r) => r.side === 1 && here.s >= r.from && here.s <= r.to)).toBe(true);
    // Nowhere on the descent bends harder to the left.
    for (let s = summit; s <= lastBale; s += track.step) {
      expect(sampleAt(track, s).curvature).toBeGreaterThanOrEqual(here.curvature);
    }
    // The outside of a left bend is the right of the road.
    expect(here.lateral).toBeGreaterThan(0);
  });

  it('is well off the rideable shoulder, and clear of the bales', () => {
    expect(BROKEN_BIKE_LATERAL).toBeGreaterThan(GAME.steering.shoulder + 2);
    expect(BROKEN_BIKE_LATERAL).toBeGreaterThan(GAME.bales.lateral + 1.5);
  });

  it('is built from boxes and a wheel in each hand, nothing else', () => {
    const b = new MeshBuilder();
    expect(addBrokenBike(b, track, flat)).toBe(true);
    // Body and arms are boxes (12 triangles each); each half adds a wheel (8 x 2 triangles).
    expect(b.triangleCount).toBeGreaterThan(60);
    expect(b.triangleCount).toBeLessThan(400);
  });
});

describe('his kit', () => {
  it('is worn by nobody in the race', () => {
    const worn = KITS.flatMap((k) => [k.jersey, k.shorts, k.helmet]);
    expect(worn).not.toContain(BROKEN_BIKE_KIT.shirt);
    expect(worn).not.toContain(BROKEN_BIKE_KIT.cap);
  });
});
