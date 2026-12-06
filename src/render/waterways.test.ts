import { describe, expect, it } from 'vitest';
import { loadTrack, toWorld } from '../track';
import { planRoadside } from './roadside';
import { sceneryFor } from './sceneryRecipes';
import { createTerrainField } from './terrainField';
import { withRunOut } from './runout';
import { PropBuilder } from './props/propKit';
import { surfaceAt } from './terrainMesh';
import {
  addCreek,
  bridgeLaps,
  canalChain,
  canalCut,
  canalWater,
  creekChain,
  creekCut,
  POOL,
} from './waterways';

const track = withRunOut(loadTrack('winters'));
const field = createTerrainField(track);
const table = sceneryFor(track.course);
const plan = planRoadside(track, field, table, 1.5);
const bridges = bridgeLaps(table);

describe('the creek of the full lap', () => {
  const [creek] = plan.creeks;
  it('is one chain from bridge to bridge, with no piece over 4.1 m and no jump', () => {
    expect(plan.creeks).toHaveLength(1);
    const chain = creekChain(track, creek!);
    expect(bridges).toContain(chain.points[0]!.s);
    expect(bridges).toContain(chain.points.at(-1)!.s);
    for (let i = 1; i < chain.points.length; i++) {
      const [a, b] = [chain.points[i - 1]!, chain.points[i]!];
      expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeLessThan(6);
    }
  });

  it('goes under the road at every bridge it meets, and switches side there', () => {
    const inside = bridges.filter((b) => b > creek!.from && b < creek!.to);
    expect(inside.length).toBeGreaterThanOrEqual(4);
    let previous = 0;
    for (const b of [creek!.from, ...inside, creek!.to]) {
      expect(Math.abs(creek!.lateralAt(b))).toBeLessThan(0.01);
    }
    for (let k = 0; k + 1 < creek!.crossings.length; k++) {
      const mid = (creek!.crossings[k]! + creek!.crossings[k + 1]!) / 2;
      const side = Math.sign(creek!.lateralAt(mid));
      expect(side).not.toBe(0);
      expect(side).not.toBe(previous);
      previous = side;
    }
  });

  it('lies in a shallow bed in the ground, never cut into the road or its shoulder', () => {
    for (let s = creek!.from; s <= creek!.to; s += 7) {
      const at = creek!.lateralAt(s);
      expect(creekCut(plan.creeks, s, at)).toBeLessThanOrEqual(1.5);
      expect(creekCut(plan.creeks, s, 0)).toBe(0);
      expect(creekCut(plan.creeks, s, 3.5)).toBe(0);
    }
    // The bed is cut where the creek runs wide of the road.
    const s = (4655 + 4888) / 2;
    expect(creekCut(plan.creeks, s, creek!.lateralAt(s))).toBeGreaterThan(1);
  });
});

describe('the canals of the full lap', () => {
  it('runs each channel straight across the road, out of view both ways or to a dam', () => {
    expect(plan.canals).toHaveLength(2);
    for (const canal of plan.canals) {
      const chain = canalChain(track, canal);
      expect(chain.points.length).toBeGreaterThan(10);
      for (let i = 1; i < chain.points.length; i++) {
        const [a, b] = [chain.points[i - 1]!, chain.points[i]!];
        expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeLessThan(8.1);
      }
      // Each end is a culvert, a dam, or at least the fog distance away.
      const [l, r] = [chain.ends[0], chain.ends[1]];
      if (l === 'culvert') expect(canal.left).toBeGreaterThanOrEqual(100);
      if (r === 'culvert') expect(canal.right).toBeGreaterThanOrEqual(100);
    }
  });

  it('joins the dam pool to the channel, level with its water', () => {
    const dam = plan.placements.find((p) => p.prop === 'diversionDam')!;
    const canal = plan.canals.find((c) => c.leftEnd === 'dam')!;
    expect(canal).toBeDefined();
    // The pool's near edge is POOL m from the weir toward the road, and meets the channel's end.
    const end = canalChain(track, canal).points[0]!;
    const pool = { x: dam.x + Math.sin(dam.yaw) * POOL, z: dam.z + Math.cos(dam.yaw) * POOL };
    expect(Math.hypot(pool.x - end.x, pool.z - end.z)).toBeLessThan(3);
    expect(dam.y + 1.25).toBeCloseTo(canalWater(track, canal.s), 6);
  });

  it('stands the dam on the ground: the ground at the weir and the pool is cut to the water, not above it', () => {
    const dam = plan.placements.find((p) => p.prop === 'diversionDam')!;
    const canal = plan.canals.find((c) => c.leftEnd === 'dam')!;
    const at = (dx: number, dz: number): number => {
      const x = dam.x + Math.cos(dam.yaw) * dx + Math.sin(dam.yaw) * dz;
      const z = dam.z - Math.sin(dam.yaw) * dx + Math.cos(dam.yaw) * dz;
      return field.heightAt(x, z);
    };
    for (const dx of [-8, 0, 8]) {
      // The weir's foot, a short way below it, and the pool.
      expect(at(dx, 0) - dam.y).toBeLessThan(0.9);
      expect(at(dx, -3) - dam.y).toBeLessThan(0.9);
      expect(at(dx, 8)).toBeLessThanOrEqual(canalWater(track, canal.s));
    }
  });

  it('ends the cut where the channel ends without a wall: it fades out over the next 40 m, at both ends', () => {
    for (const canal of plan.canals) {
      const weightAt = (lateral: number): number =>
        canalCut(track, plan.canals, canal.s, lateral)?.weight ?? 0;
      for (const [edge, sign] of [
        [canal.right, 1],
        [canal.left + (canal.leftEnd === 'dam' ? POOL + 14 : 0), -1],
      ] as const) {
        expect(weightAt(sign * (edge - 10))).toBeCloseTo(1, 6);
        let last = weightAt(sign * (edge + 6));
        for (let d = edge + 11; d <= edge + 60; d += 5) {
          const w = weightAt(sign * d);
          expect(last - w, `${sign * d} m`).toBeLessThan(0.3);
          last = w;
        }
        expect(last).toBe(0);
      }
    }
  });

  it('cuts the ground to the lining at the canal, and leaves the road alone', () => {
    const canal = plan.canals[0]!;
    const road = toWorld(track, canal.s, 0);
    const over = toWorld(track, canal.s, 30);
    expect(field.heightAt(over.x, over.z)).toBeLessThanOrEqual(road.y);
  });
});

describe('the water as drawn', () => {
  it('faces up: every triangle of the creek ribbon looks up', () => {
    const creek = new PropBuilder();
    for (const c of plan.creeks) addCreek(() => creek, field, track, c);
    const g = creek.build();
    const n = g.getAttribute('normal');
    expect(n.count).toBeGreaterThan(300);
    for (let i = 0; i < n.count; i++) expect(n.getY(i)).toBeGreaterThan(0.7);
  });

  it('lies at or above the drawn ground: no creek ribbon under the terrain grid', () => {
    const b = new PropBuilder();
    for (const c of plan.creeks) addCreek(() => b, field, track, c);
    const p = b.build().getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      expect(p.getY(i)).toBeGreaterThan(surfaceAt(field, p.getX(i), p.getZ(i)));
    }
  });
});
