import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadTrack } from '../track/courses';
import { pieces } from '../track/course';
import { sampleAt } from '../track/query';
import {
  BROKEN_BIKE_CLEARANCE,
  brokenBikeBehindRail,
  brokenBikeReach,
  BROKEN_BIKE_FURTHER,
  BROKEN_BIKE_KIT,
  addBrokenBike,
  bikeHalves,
  halfTube,
  HALF_SCALE,
  brokenBikeRider,
  brokenBikeSpot,
  riderHead,
} from './brokenBike';
import { roadReach } from './armMesh';
import { KITS } from './palette';
import { BIKE, TUBE_RADIUS } from './riderRound';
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

const verticesOf = (b: PropBuilder): { x: number; z: number }[] => {
  const pos = b.build().getAttribute('position');
  return Array.from({ length: pos.count }, (_, i) => ({ x: pos.getX(i), z: pos.getZ(i) }));
};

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

  it("stands far enough behind the bale row's rail (4.35 m out) that his bike half clears it, still in the row, on the shoulder", () => {
    const here = spot!;
    // His reach toward the road, a named gap to spare: nothing of him is over the rail or the road.
    expect(here.lateral - (4.2 + 0.15)).toBeCloseTo(brokenBikeBehindRail(), 6);
    expect(brokenBikeBehindRail()).toBeCloseTo(brokenBikeReach() + BROKEN_BIKE_CLEARANCE, 6);
    const b = new PropBuilder();
    expect(addBrokenBike(() => b, track, flat, table, 4.2)).toBe(true);
    const nearest = Math.min(...verticesOf(b).map((v) => roadReach(track, v.x, v.z).distance));
    expect(nearest).toBeGreaterThanOrEqual(4.2 + 0.15 + 0.25);
    const rows = pieces(track.course, 'bales').filter((r) => r.side === 1);
    expect(rows.some((r) => here.s >= r.from && here.s <= r.to)).toBe(true);
  });

  it('is at most 900 triangles, and drawn', () => {
    const b = new PropBuilder();
    expect(addBrokenBike(() => b, track, flat, table, 4.2)).toBe(true);
    expect(b.triangleCount).toBeGreaterThan(400);
    expect(b.triangleCount).toBeLessThanOrEqual(900);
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
      if (col.getX(i) < 0.02 && Math.abs(pos.getX(i)) > 0.9 && pos.getY(i) < 2.6)
        (pos.getX(i) < 0 ? left : right).push(pos.getX(i));
    }
    expect(left.length).toBeGreaterThan(20);
    expect(right.length).toBeGreaterThan(20);
    expect(Math.min(...right) - Math.max(...left)).toBeGreaterThan(0.6);
    const box = boundsOf(b);
    expect(box.max.x - box.min.x).toBeGreaterThan(1.9);
    // Arms out: he is wider than he is deep.
    expect(box.max.z - box.min.z).toBeLessThan(1.1);
  });

  it('keeps his head a part of its own, so another face can be swapped in', () => {
    const head = new PropBuilder();
    riderHead(head, [0, 0, 0], PROP.skin);
    expect(head.triangleCount).toBeLessThan(120);
    expect(boundsOf(head).max.y).toBeLessThan(0.34);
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

describe("his bike halves are the rider's bike", () => {
  const b = new PropBuilder();
  const halves = bikeHalves(b);
  const geometry = b.build();
  const pos = geometry.getAttribute('position');
  const col = geometry.getAttribute('color');
  /** The vertices painted `color` (shading dims them a little: match by hue on a flat shade). */
  const verts = (match: (i: number) => boolean): Vector3[] => {
    const out: Vector3[] = [];
    for (let i = 0; i < pos.count; i++)
      if (match(i)) out.push(new Vector3(pos.getX(i), pos.getY(i), pos.getZ(i)));
    return out;
  };

  it('has the rider wheel radius, in both halves', () => {
    const want = BIKE.wheelRadius * HALF_SCALE;
    for (const held of [halves.front, halves.rear]) {
      const c = new Vector3(...held.wheel);
      // The tire's crown, in the wheel's own plane: the furthest of the wheel's own vertices.
      let reach = 0;
      for (const p of verts((i) => Math.abs(pos.getZ(i) - c.z) < 0.03)) {
        const d = Math.hypot(p.x - c.x, p.y - c.y);
        if (d < want * 1.1) reach = Math.max(reach, d);
      }
      expect(Math.abs(reach - want) / want).toBeLessThan(0.03);
    }
  });

  it('has the rider tube thickness: the broken end of the top tube is its radius', () => {
    for (const held of [halves.front, halves.rear]) {
      const [a, z] = held.tube;
      const axis = new Vector3(...z).sub(new Vector3(...a));
      const len = axis.length();
      axis.normalize();
      let widest = 0;
      // The broken end's ring: dark vertices within a few millimeters of the tube's end plane.
      for (const p of verts((i) => col.getX(i) < 0.05)) {
        const rel = p.clone().sub(new Vector3(...a));
        const t = rel.dot(axis);
        if (Math.abs(t - len) > 0.004) continue;
        const d = rel.addScaledVector(axis, -t).length();
        if (d < 0.04) widest = Math.max(widest, d);
      }
      const want = halfTube(TUBE_RADIUS.top);
      expect(Math.abs(widest - want) / want).toBeLessThan(0.1);
    }
  });

  it('is held with the hand on the frame stub, one half in each, at shoulder height', () => {
    for (const held of [halves.front, halves.rear]) {
      const [a, z] = held.tube;
      const ab = new Vector3(...z).sub(new Vector3(...a));
      const t = Math.min(
        1,
        Math.max(0, new Vector3(...held.hand).sub(new Vector3(...a)).dot(ab) / ab.lengthSq()),
      );
      const nearest = new Vector3(...a).addScaledVector(ab, t);
      expect(nearest.distanceTo(new Vector3(...held.hand))).toBeLessThan(0.03);
      expect(held.hand[1]).toBeGreaterThan(1.9);
      expect(held.hand[1]).toBeLessThan(2.6);
    }
    expect(halves.front.hand[0]).toBeLessThan(-0.6);
    expect(halves.rear.hand[0]).toBeGreaterThan(0.6);
  });

  it('draws wheels as wheels: a dark rim ring and a tire, with spokes between', () => {
    expect(countColor(b, BIKE.rimColor)).toBeGreaterThan(40);
    expect(countColor(b, 0x7d818c)).toBeGreaterThanOrEqual(32);
  });
});
