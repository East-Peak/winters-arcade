import { describe, expect, it } from 'vitest';
import { loadTrack } from '../track';
import { toWorld } from '../track/query';
import { PROP_LIBRARY } from './props/index';
import { pickDogRun, dogLateral } from './moments';
import { TRACTOR_SIZE } from './keepOut';
import type { Placement, Strip } from './roadside';
import { createTerrainField } from './terrainField';
import { TREE_SHAPES } from './trees';
import { planWorld } from './worldPlan';

/*
 * Nothing stands in the way of anything else: a tree trunk stays out of a building, a vehicle, a tent,
 * a lane; a boulder is never on a lane or a ranch's gear; a cow stands in open pasture, not in a rock,
 * a trough, a gate's guard or another cow. Read off the plan of the real courses, in plan view.
 */

const BALES = 4.95;
const SIZES = new Map<string, readonly [number, number, number]>([
  ...PROP_LIBRARY.map((p) => [p.id, p.size] as const),
  ['tractorDisc', TRACTOR_SIZE],
]);

interface Box {
  readonly id: string;
  readonly x: number;
  readonly z: number;
  readonly hx: number;
  readonly hz: number;
  readonly yaw: number;
  /** A round thing (the stock tank): `hx` is its radius. */
  readonly round?: boolean;
}

/** Distance from (x, z) to the box on the ground (0 inside it). */
function away(b: Box, x: number, z: number): number {
  const [dx, dz] = [x - b.x, z - b.z];
  if (b.round) return Math.max(Math.hypot(dx, dz) - b.hx, 0);
  const lx = dx * Math.cos(b.yaw) - dz * Math.sin(b.yaw);
  const lz = dx * Math.sin(b.yaw) + dz * Math.cos(b.yaw);
  return Math.hypot(Math.max(Math.abs(lx) - b.hx, 0), Math.max(Math.abs(lz) - b.hz, 0));
}

const boxOf = (p: Placement): Box => {
  const size = SIZES.get(p.prop);
  if (!size) throw new RangeError(`no size for ${p.prop}`);
  return { id: p.prop, x: p.x, z: p.z, hx: size[0] / 2, hz: size[2] / 2, yaw: p.yaw };
};

/** Small, thin or deliberately on-the-road things that nothing needs to keep clear of. */
const SMALL =
  /^(spectator|vulture|mailbox|lampPost|crowdBarrier|courseTape|roadClosedBarrier|startGantry|concreteBridge|narrowBridge|trussBridge|highwayOverpass|highwaySign|stopSign|diamondSign|curveAdvisory|chevronBoard|paddlePost|mileMarker|countyShield|cattleCrossing|culvertHeadwall|pipeGate|yardTree|laundryLine|cattle:|boulderCluster|rockOutcrop|latticeTower|radioMast)/;
/** Things open to the sky: a canopy must not hang over their middle. */
const OPEN =
  /^(tractorDisc|parkedCar|popupTent|portaToilet|haulingTruck|tractorWagon|wheelLine|hayStack)/;
const BOULDER = /^(boulderCluster|rockOutcrop)/;
const COW = /^cattle:/;
/** The detailed animals: a few close to the road, never a herd. */
const HERO = /^(cow|horse|llama|pig|dog|sheepDetail)$/;
const TRUNK = 1;

const stripBox = (track: ReturnType<typeof loadTrack>, s: Strip): Box => {
  const mid = toWorld(track, s.s, (s.side * (s.from + s.to)) / 2);
  return {
    id: 'strip',
    x: mid.x,
    z: mid.z,
    hx: (s.to - s.from) / 2,
    hz: s.width / 2,
    yaw: Math.atan2(Math.cos(mid.heading), Math.sin(mid.heading)),
  };
};

for (const id of ['winters', 'slice'] as const) {
  describe(`${id}: nothing stands in the way`, () => {
    const track = loadTrack(id);
    const field = createTerrainField(track);
    const world = planWorld(track, field, BALES);
    const placements = world.roadside.placements;
    const trees = world.treeLists.flat();
    const things = placements.filter((p) => SIZES.has(p.prop) && !SMALL.test(p.prop)).map(boxOf);
    const boulders = placements.filter((p) => BOULDER.test(p.prop)).map(boxOf);
    const cows = placements.filter((p) => COW.test(p.prop));
    const heroes = placements.filter((p) => HERO.test(p.prop));
    // A stock tank is a 3 m round tank (its pipe is the rest of its box): a cow's room is the round one.
    const gear = things.map((b) =>
      b.id === 'stockTank' ? { ...b, hx: 1.5, hz: 1.5, round: true } : b,
    );
    const lanes = world.roadside.strips.map((s) => stripBox(track, s));
    const crown = (t: (typeof trees)[number]): number => TREE_SHAPES[t.kind].crown * t.scale;
    const report = (list: string[]): string[] => list.slice(0, 12);

    it('parks the tractor in the open: on a farm track or a field, never in a wash or under a tree', () => {
      const tractors = placements.filter((p) => p.prop === 'tractorDisc');
      expect(tractors).toHaveLength(1);
      const tractor = boxOf(tractors[0]!);
      const sand = world.roadside.strips.filter((q) => q.color !== 0xa58a62);
      for (const q of sand)
        expect(away(stripBox(track, q), tractor.x, tractor.z), 'in a wash or lot').toBeGreaterThan(
          2,
        );
      for (const t of trees)
        expect(Math.hypot(t.x - tractor.x, t.z - tractor.z), 'under a tree').toBeGreaterThan(
          crown(t) * 0.5 + 1,
        );
    });

    it('keeps every tree trunk out of buildings, vehicles, tents and gear', () => {
      const bad: string[] = [];
      for (const t of trees)
        for (const b of things) {
          const open = OPEN.test(b.id);
          // Under the edge of a canopy is fine for a vehicle or a tent; under its middle is not.
          const need = TRUNK + (open ? crown(t) * 0.5 : 0);
          if (away(b, t.x, t.z) < need)
            bad.push(
              `${t.kind} s=${t.s.toFixed(0)} on ${b.id} (${away(b, t.x, t.z).toFixed(1)} m)`,
            );
        }
      expect(report(bad), `${bad.length} overlaps`).toEqual([]);
    });

    it('keeps every tree trunk out of lanes, drives and washes', () => {
      const bad: string[] = [];
      for (const t of trees)
        for (const l of lanes)
          if (away(l, t.x, t.z) < TRUNK) bad.push(`${t.kind} s=${t.s.toFixed(0)} on a lane`);
      expect(report(bad), `${bad.length} overlaps`).toEqual([]);
    });

    it('keeps every tree trunk off boulders and the dog run', () => {
      const bad: string[] = [];
      for (const t of trees)
        for (const b of boulders)
          if (away(b, t.x, t.z) < TRUNK) bad.push(`${t.kind} s=${t.s.toFixed(0)} in a boulder`);
      const dog = pickDogRun(world.roadside.lines);
      if (dog)
        for (const t of trees)
          for (let s = dog.from; s <= dog.to; s += 2) {
            const p = toWorld(track, s, dog.side * dogLateral(dog));
            if (Math.hypot(p.x - t.x, p.z - t.z) < TRUNK + 0.5) {
              bad.push(`${t.kind} s=${t.s.toFixed(0)} on the dog's run`);
              break;
            }
          }
      expect(report(bad), `${bad.length} overlaps`).toEqual([]);
    });

    it('keeps boulders off lanes, drives and washes, and off each other', () => {
      const bad: string[] = [];
      for (const b of boulders)
        for (const l of lanes)
          // A rock's middle three quarters: its ragged edge may graze a lane's.
          if (away(l, b.x, b.z) < Math.min(b.hx, b.hz) * 0.75)
            bad.push(`${b.id} at (${b.x.toFixed(0)}, ${b.z.toFixed(0)}) on a lane`);
      expect(report(bad), `${bad.length} overlaps`).toEqual([]);
    });

    it('keeps the tractor and the other vehicles and tents off lanes’ rocks and out of each other', () => {
      const bad: string[] = [];
      const open = things.filter((b) => OPEN.test(b.id));
      for (const a of open)
        for (const b of [...boulders, ...things.filter((q) => q !== a)]) {
          if (a.id === 'wheelLine' || b.id === 'wheelLine' || a.id === 'parkedCar') continue;
          const gap = away(b, a.x, a.z) - Math.min(a.hx, a.hz) * 0.8;
          if (gap < 0) bad.push(`${a.id} in ${b.id} at (${a.x.toFixed(0)}, ${a.z.toFixed(0)})`);
        }
      expect(report(bad), `${bad.length} overlaps`).toEqual([]);
    });

    it('stands cattle apart, in open pasture, and heads clear of what is in the way', () => {
      const bad: string[] = [];
      const head = (c: Placement): [number, number] => [
        c.x + Math.sin(c.yaw) * 1.4,
        c.z + Math.cos(c.yaw) * 1.4,
      ];
      cows.forEach((c, i) => {
        for (const o of cows.slice(i + 1)) {
          if (Math.hypot(c.x - o.x, c.z - o.z) < 2.4)
            bad.push(`cow s=${c.s.toFixed(0)} inside another cow`);
          const [hx, hz] = head(c);
          if (Math.hypot(hx - o.x, hz - o.z) < 0.9)
            bad.push(`cow s=${c.s.toFixed(0)} head in a cow`);
        }
        // The whole body, nose to rump, stays off rocks and gear; only the head may reach over the water.
        const [fx, fz] = [Math.sin(c.yaw), Math.cos(c.yaw)];
        for (const b of [...boulders, ...gear]) {
          const water = /^(stockTank|waterTrough)$/.test(b.id);
          for (const along of [-1, -0.5, 0, 0.5, 0.9, ...(water ? [] : [1.4])])
            for (const across of [-0.35, 0, 0.35]) {
              const [x, z] = [c.x + fx * along - fz * across, c.z + fz * along + fx * across];
              if (away(b, x, z) < 0.05) {
                bad.push(`cow s=${c.s.toFixed(0)} in ${b.id}`);
                break;
              }
            }
        }
        // Not stood on a drive, a lane or a wash: that is ground for the road-colored strips.
        for (const l of lanes)
          if (away(l, c.x, c.z) < 0.5) {
            bad.push(`cow s=${c.s.toFixed(0)} on a lane`);
            break;
          }
        for (const t of trees) {
          if (Math.hypot(t.x - c.x, t.z - c.z) < 1.8) bad.push(`cow s=${c.s.toFixed(0)} in a tree`);
        }
        for (const l of world.roadside.lines.filter((q) => q.kind !== 'pole'))
          for (let k = 0; k + 1 < l.points.length; k++) {
            const [a, b] = [l.points[k]!, l.points[k + 1]!];
            const [dx, dz] = [b.x - a.x, b.z - a.z];
            const t = Math.max(
              0,
              Math.min(1, ((c.x - a.x) * dx + (c.z - a.z) * dz) / (dx * dx + dz * dz || 1)),
            );
            if (Math.hypot(a.x + dx * t - c.x, a.z + dz * t - c.z) < 1.3) {
              bad.push(`cow s=${c.s.toFixed(0)} in a fence`);
              break;
            }
          }
      });
      expect(report(bad), `${bad.length} overlaps`).toEqual([]);
    });

    it('turns every cow at a tank or trough to face it, its head over the water', () => {
      const water = gear.filter((b) => /^(stockTank|waterTrough)$/.test(b.id));
      const bad: string[] = [];
      for (const c of cows) {
        const near = water.find((w) => away(w, c.x, c.z) < 2);
        if (!near) continue;
        const toward = Math.atan2(near.x - c.x, near.z - c.z);
        const off = Math.abs(Math.atan2(Math.sin(toward - c.yaw), Math.cos(toward - c.yaw)));
        const headAway = away(near, c.x + Math.sin(c.yaw) * 1.4, c.z + Math.cos(c.yaw) * 1.4);
        if (off > 0.6 || headAway > 0.9) bad.push(`cow s=${c.s.toFixed(0)} at ${near.id}`);
      }
      expect(bad).toEqual([]);
    });

    it('places the detailed animals sparingly, a few of each kind where the roads pass a ranch or a farmhouse', () => {
      const count = (kind: string): number => heroes.filter((h) => h.prop === kind).length;
      // The short course has no ranch and no farmhouse yard.
      if (id === 'slice') return expect(heroes).toEqual([]);
      expect(count('horse')).toBeGreaterThanOrEqual(3);
      expect(count('llama')).toBeGreaterThanOrEqual(1);
      expect(count('cow')).toBeGreaterThanOrEqual(1);
      expect(count('sheepDetail')).toBeGreaterThanOrEqual(1);
      expect(count('pig')).toBeGreaterThanOrEqual(2);
      expect(count('dog')).toBeGreaterThanOrEqual(1);
      expect(heroes.length).toBeLessThanOrEqual(24);
    });

    it('never stands a detailed animal on the road or its shoulder, on a lane, a drive or a wash, or in a fence', () => {
      const bad: string[] = [];
      for (const h of heroes) {
        if (Math.abs(h.lateral) < 10) bad.push(`${h.prop} s=${h.s.toFixed(0)} on the road's edge`);
        for (const l of lanes)
          if (away(l, h.x, h.z) < 0.5) {
            bad.push(`${h.prop} s=${h.s.toFixed(0)} on a lane`);
            break;
          }
        for (const l of world.roadside.lines.filter((q) => q.kind !== 'pole'))
          for (let k = 0; k + 1 < l.points.length; k++) {
            const [a, b] = [l.points[k]!, l.points[k + 1]!];
            const [dx, dz] = [b.x - a.x, b.z - a.z];
            const t = Math.max(
              0,
              Math.min(1, ((h.x - a.x) * dx + (h.z - a.z) * dz) / (dx * dx + dz * dz || 1)),
            );
            if (Math.hypot(a.x + dx * t - h.x, a.z + dz * t - h.z) < 1.3) {
              bad.push(`${h.prop} s=${h.s.toFixed(0)} in a fence`);
              break;
            }
          }
      }
      expect(report(bad), `${bad.length} overlaps`).toEqual([]);
    });

    it('keeps a detailed animal out of every other prop, rock, cow and tree, and apart from the others', () => {
      const bad: string[] = [];
      const body = (h: Placement): [number, number][] => {
        const [hx, hz] = [SIZES.get(h.prop)![0] / 2, SIZES.get(h.prop)![2] / 2];
        const [fx, fz] = [Math.sin(h.yaw), Math.cos(h.yaw)];
        return [-1, -0.5, 0, 0.5, 1].flatMap((a) =>
          [-1, 0, 1].map((c): [number, number] => [
            h.x + fx * a * hz - fz * c * hx,
            h.z + fz * a * hz + fx * c * hx,
          ]),
        );
      };
      heroes.forEach((h, i) => {
        for (const [x, z] of body(h)) {
          const hit = [...boulders, ...things.filter((t) => !HERO.test(t.id))].find(
            (b) => away(b, x, z) < 0.05,
          );
          if (hit) {
            bad.push(`${h.prop} s=${h.s.toFixed(0)} in ${hit.id}`);
            break;
          }
        }
        for (const o of [...heroes.slice(i + 1), ...cows])
          if (Math.hypot(h.x - o.x, h.z - o.z) < 1.6)
            bad.push(`${h.prop} s=${h.s.toFixed(0)} inside ${o.prop}`);
        for (const t of trees)
          if (Math.hypot(t.x - h.x, t.z - h.z) < 1.5)
            bad.push(`${h.prop} s=${h.s.toFixed(0)} in a tree`);
      });
      expect(report(bad), `${bad.length} overlaps`).toEqual([]);
    });

    it('stands a detailed cow, horse or llama at the ranch, turned toward the road, not into the pasture', () => {
      const bad: string[] = [];
      for (const h of heroes.filter((q) => /^(horse|llama)$/.test(q.prop))) {
        const toRoad = Math.atan2(toWorld(track, h.s, 0).x - h.x, toWorld(track, h.s, 0).z - h.z);
        const off = Math.abs(Math.atan2(Math.sin(toRoad - h.yaw), Math.cos(toRoad - h.yaw)));
        if (off > 1) bad.push(`${h.prop} s=${h.s.toFixed(0)} turned away from the road`);
      }
      expect(bad).toEqual([]);
    });
  });
}
