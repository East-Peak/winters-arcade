import { describe, expect, it } from 'vitest';
import { loadTrack } from '../track/courses';
import { pieces } from '../track/course';
import { sampleAt } from '../track/query';
import {
  BROKEN_BIKE_BEHIND_RAIL,
  BROKEN_BIKE_FURTHER,
  BROKEN_BIKE_KIT,
  addBrokenBike,
  brokenBikeRider,
  brokenBikeSpot,
  riderHead,
} from './brokenBike';
import { KITS } from './palette';
import { boundsOf, countColor } from './props/propHarness';
import { PropBuilder } from './props/propKit';
import { PROP } from './props/propPalette';
import { sceneryFor } from './sceneryRecipes';
import type { TerrainField } from './terrainField';

const flat = {
  bounds: { minX: -10000, maxX: 10000, minZ: -10000, maxZ: 10000 },
  heightAt: () => 0,
  probe: () => ({ distance: 50, roadY: 0, s: 0 }),
} as unknown as TerrainField;

describe.each(['slice', 'winters'] as const)('the broken bike on %s', (id) => {
  const track = loadTrack(id);
  const table = sceneryFor(track.course);
  const spot = brokenBikeSpot(track, 4.2);

  it("stands on the outside of the descent's hardest left bend, 60 to 90 m down it (a named distance)", () => {
    expect(spot).not.toBeNull();
    const here = spot!;
    expect(here.curvature).toBeLessThan(0);
    expect(sampleAt(track, here.bend).curvature).toBe(here.curvature);
    const summit = pieces(track.course, 'kom')[0]!.at;
    const rows = pieces(track.course, 'bales');
    const lastBale = Math.max(...rows.map((r) => r.to));
    expect(here.bend).toBeGreaterThan(summit);
    // Nowhere on the descent bends harder to the left than the bend he is down from.
    for (let s = summit; s <= lastBale; s += track.step) {
      expect(sampleAt(track, s).curvature).toBeGreaterThanOrEqual(here.curvature);
    }
    expect(BROKEN_BIKE_FURTHER).toBeGreaterThanOrEqual(60);
    expect(BROKEN_BIKE_FURTHER).toBeLessThanOrEqual(90);
    expect(here.s).toBeCloseTo(here.bend + BROKEN_BIKE_FURTHER, 6);
    // The outside of a left bend is the right of the road.
    expect(here.lateral).toBeGreaterThan(0);
  });

  it("stands 1.2 to 1.8 m behind the bale row's rail (4.35 m out), on the shoulder, not out in the field", () => {
    const here = spot!;
    expect(BROKEN_BIKE_BEHIND_RAIL).toBeGreaterThanOrEqual(1.2);
    expect(BROKEN_BIKE_BEHIND_RAIL).toBeLessThanOrEqual(1.8);
    expect(here.lateral - (4.2 + 0.15)).toBeCloseTo(BROKEN_BIKE_BEHIND_RAIL, 6);
    // Still inside the row, so the rail is there between him and the road.
    const rows = pieces(track.course, 'bales').filter((r) => r.side === 1);
    expect(rows.some((r) => here.s >= r.from && here.s <= r.to)).toBe(true);
  });

  it('is at most 1,500 triangles, and drawn', () => {
    const b = new PropBuilder();
    expect(addBrokenBike(() => b, track, flat, table, 4.2)).toBe(true);
    expect(b.triangleCount).toBeGreaterThan(400);
    expect(b.triangleCount).toBeLessThanOrEqual(1500);
  });
});

describe('the rider and his broken bike', () => {
  const b = new PropBuilder();
  brokenBikeRider(b);

  it('wears a helmet and glasses, a jersey in a kit nobody in the race wears, bib shorts, white shoes, a scuffed knee', () => {
    expect(countColor(b, BROKEN_BIKE_KIT.shirt)).toBeGreaterThan(20);
    expect(countColor(b, BROKEN_BIKE_KIT.cap)).toBeGreaterThan(10);
    expect(countColor(b, 0x1c2430)).toBeGreaterThan(5);
    expect(countColor(b, 0x232428)).toBeGreaterThan(20);
    expect(countColor(b, 0xe4e0d4)).toBeGreaterThan(5);
    expect(countColor(b, 0x8c4a3a)).toBeGreaterThan(3);
  });

  it('holds the two halves apart: a wheel in each hand, a metre and a half or more between them', () => {
    const geometry = b.build();
    const pos = geometry.getAttribute('position');
    const col = geometry.getAttribute('color');
    const tire = (hex: number): boolean => hex > 0;
    void tire;
    const left: number[] = [];
    const right: number[] = [];
    for (let i = 0; i < pos.count; i++) {
      // The tire's near-black, away from the rider's own dark parts: low in the frame at x beyond 0.5.
      if (col.getX(i) < 0.02 && Math.abs(pos.getX(i)) > 0.5 && pos.getY(i) < 1.0)
        (pos.getX(i) < 0 ? left : right).push(pos.getX(i));
    }
    expect(left.length).toBeGreaterThan(20);
    expect(right.length).toBeGreaterThan(20);
    expect(Math.min(...right) - Math.max(...left)).toBeGreaterThan(0.6);
    const box = boundsOf(b);
    expect(box.max.x - box.min.x).toBeGreaterThan(1.9);
    // Arms out: he is wider than he is deep.
    expect(box.max.z - box.min.z).toBeLessThan(0.7);
  });

  it('keeps his head a part of its own, so another face can be swapped in', () => {
    const head = new PropBuilder();
    riderHead(head, [0, 0, 0], PROP.skin);
    expect(head.triangleCount).toBeLessThan(120);
    expect(boundsOf(head).max.y).toBeLessThan(0.22);
  });

  it('breaks the frame jagged at both halves: bright broken ends on each side', () => {
    expect(countColor(b, 0xf4efe4)).toBeGreaterThanOrEqual(4);
  });
});

describe('his kit', () => {
  it('is worn by nobody in the race', () => {
    const worn = KITS.flatMap((k) => [k.jersey, k.shorts, k.helmet]);
    expect(worn).not.toContain(BROKEN_BIKE_KIT.shirt);
    expect(worn).not.toContain(BROKEN_BIKE_KIT.cap);
  });
});
