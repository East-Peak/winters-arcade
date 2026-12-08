import { describe, expect, it } from 'vitest';
import { pieces } from '../track';
import { loadTrack, toWorld } from '../track';
import { leanGap } from './props/person';
import { buildingSeed } from './props/buildingKit';
import { distanceToRect, furnitureOf, inBlockFrame } from './props/townFurniture';
import { PROP_LIBRARY } from './props/index';
import { SCALED_FLAT } from './props/smoothProps';
import { ASPHALT_COLOR } from './bank';
import { PROP } from './props/propPalette';
import { withRunOut } from './runout';
import { findBends, gameplayAvoid, markerStations, ON_ROAD, planRoadside } from './roadside';
import { planLines } from './lines';
import { settleRoadside } from './settle';
import { planDetail } from './groundDetail';
import { sceneryFor } from './sceneryRecipes';
import { surfaceAt } from './terrainMesh';
import { shoulderAt } from './sceneryZones';
import { createTerrainField } from './terrainField';

const track = withRunOut(loadTrack('winters'));
const field = createTerrainField(track);
const table = sceneryFor(track.course);
const BALES = 1.5;
const plan = planRoadside(track, field, table, BALES);
const all = plan.placements;
const of = (prop: string | RegExp, from = 0, to = 1e9) =>
  all.filter(
    (p) =>
      (typeof prop === 'string' ? p.prop === prop : prop.test(p.prop)) && p.s >= from && p.s <= to,
  );

const turnOf = (s: number): number => track.samples[Math.round(s / track.step)]!.curvature;

describe('finding the bends from the road', () => {
  it('finds the three tightest bends of the climb, apart, in order, by curvature', () => {
    const bends = findBends(track, 2600, 3400, 3, 150);
    expect(bends).toHaveLength(3);
    for (let i = 1; i < bends.length; i++) {
      expect(bends[i]!.peak - bends[i - 1]!.peak).toBeGreaterThanOrEqual(150);
    }
    for (const b of bends) {
      expect(b.start).toBeLessThanOrEqual(b.peak);
      expect(b.end).toBeGreaterThanOrEqual(b.peak);
      expect(b.turn).toBe(turnOf(b.peak) >= 0 ? 1 : -1);
    }
  });

  it('keeps out of the ranges it is told to', () => {
    const open = findBends(track, 3400, 4300, 3, 100);
    const [first] = open;
    const skipped = findBends(track, 3400, 4300, 3, 100, [[first!.peak - 5, first!.peak + 5]]);
    expect(skipped.some((b) => Math.abs(b.peak - first!.peak) < 5)).toBe(false);
  });
});

describe('the props of the full lap', () => {
  it('are the props of the library, all of them', () => {
    const known = new Set([...PROP_LIBRARY.map((p) => p.id)]);
    for (const p of all) {
      const id = p.prop.startsWith('spectator:') ? p.prop : p.prop;
      expect(known.has(id)).toBe(true);
    }
  });

  it('are the same every time', () => {
    // The creeks hold functions: compare what they hold at three points.
    const same = (q: typeof plan) => ({
      ...q,
      creeks: q.creeks.map((c) => [c.from, c.to, c.lateralAt(c.from + 50), c.lateralAt(c.to - 70)]),
    });
    expect(same(planRoadside(track, field, table, BALES))).toEqual(same(plan));
  });

  it('stay off the rideable shoulder, bar the bridge kits and the gantry that frame the road', () => {
    for (const p of all) {
      if (ON_ROAD.has(p.prop)) continue;
      if (p.prop === 'vulture') continue;
      const out = shoulderAt(table, p.s).out;
      // (A mailbox stands at the shoulder's edge by its drive, 0.5 m beyond it.)
      expect(Math.abs(p.lateral)).toBeGreaterThanOrEqual(
        out + (p.prop === 'mailboxCluster' ? 0.4 : 1) - 1e-6,
      );
    }
  });

  it('stand on the ground they are placed on', () => {
    for (const p of all) {
      if (p.prop === 'vulture' || ON_ROAD.has(p.prop)) continue;
      // A dam stands level with the canal's water, which its pool joins.
      if (p.prop === 'diversionDam') continue;
      expect(p.y).toBeCloseTo(surfaceAt(field, p.x, p.z) - 0.05, 6);
    }
  });

  it('keep clear of the feed tents, the arches and the bale rows', () => {
    for (const a of gameplayAvoid(track, BALES)) {
      for (const p of all) {
        if (
          ON_ROAD.has(p.prop) ||
          p.prop.startsWith('spectator') ||
          p.prop === 'crowdBarrier' ||
          // A mailbox stands at the shoulder's edge by its drive, as close to the road as that.
          p.prop === 'mailboxCluster'
        )
          continue;
        if (p.s < a.from || p.s > a.to) continue;
        if (a.side !== 0 && Math.sign(p.lateral) !== a.side) continue;
        expect(Math.abs(p.lateral)).toBeGreaterThanOrEqual(a.within);
      }
    }
  });
});

const houses = (from: number, to: number) => of(/^(ruralHouse|farmhouse)$/, from, to);
const left = <T extends { lateral: number }>(list: T[]): T[] => list.filter((p) => p.lateral < 0);
const right = <T extends { lateral: number }>(list: T[]): T[] => list.filter((p) => p.lateral > 0);

const STUBS = new Set([2872, 2896, 2932, 3077]);

describe('drives, mailboxes, side roads and stop signs, lap-wide', () => {
  const homes = all.filter((p) => /^(ruralHouse|farmhouse)$/.test(p.prop));
  const drivesOf = (home: (typeof homes)[number]) =>
    plan.strips.filter(
      (s) =>
        !s.color &&
        s.width === 3.5 &&
        s.side === Math.sign(home.lateral) &&
        Math.abs(s.s - (home.s - 4)) < 0.01,
    );

  it('runs every drive from the road shoulder to the house, in pieces that follow the ground', () => {
    expect(homes.length).toBeGreaterThan(30);
    for (const home of homes) {
      const pieces = drivesOf(home);
      expect(pieces.length, `home at ${Math.round(home.s)}`).toBeGreaterThanOrEqual(2);
      // The near end is on the road's own shoulder (3.5 m is the asphalt's edge), the far end at the house's front.
      expect(Math.min(...pieces.map((p) => p.from))).toBeLessThanOrEqual(4.0);
      expect(Math.max(...pieces.map((p) => p.to))).toBeGreaterThan(Math.abs(home.lateral) - 8);
      expect(Math.max(...pieces.map((p) => p.to))).toBeLessThan(Math.abs(home.lateral));
      const sorted = [...pieces].sort((a, b) => a.from - b.from);
      for (let i = 1; i < sorted.length; i++)
        expect(sorted[i]!.from).toBeCloseTo(sorted[i - 1]!.to, 6);
      for (const p of pieces) {
        expect(p.to - p.from).toBeLessThanOrEqual(5.01);
        expect(p.shoulder).toBe(shoulderAt(table, p.s).out);
      }
    }
  });

  it('puts every mailbox within 0.6 m of the shoulder edge, beside its drive, and none in the grass', () => {
    const boxes = all.filter((p) => p.prop === 'mailboxCluster');
    expect(boxes.length).toBe(homes.length);
    for (const box of boxes) {
      const out = shoulderAt(table, box.s).out;
      expect(Math.abs(box.lateral) - out).toBeLessThanOrEqual(0.6);
      expect(Math.abs(box.lateral) - out).toBeGreaterThanOrEqual(0.3);
      const home = homes.find(
        (h) => Math.sign(h.lateral) === Math.sign(box.lateral) && Math.abs(h.s - 4 - box.s) < 4.5,
      );
      expect(home, `mailbox at ${Math.round(box.s)}`).toBeDefined();
    }
  });

  it('joins every side-road stub to the shoulder: its first piece starts on the shoulder', () => {
    const stubs = [
      ...new Map(
        plan.strips
          .filter((s) => STUBS.has(Math.round(s.s)) && s.width === 3.5)
          .map((s) => [s.s, s]),
      ).values(),
    ];
    expect(stubs).toHaveLength(4);
    for (const stub of stubs) {
      const same = plan.strips.filter((p) => p.s === stub.s && p.width === 3.5);
      expect(Math.min(...same.map((p) => p.from))).toBeLessThanOrEqual(4.0);
      for (const p of same) expect(p.shoulder).toBe(shoulderAt(table, p.s).out);
    }
  });

  it('stands a stop sign only at the mouth of a side road, beside it, facing along it', () => {
    const signs = all.filter((p) => p.prop === 'stopSign');
    expect(signs.length).toBe(plan.junctions.length);
    expect(signs.length).toBeGreaterThanOrEqual(2);
    for (const sign of signs) {
      const j = plan.junctions.find((q) => Math.hypot(q.sign.x - sign.x, q.sign.z - sign.z) < 0.5)!;
      expect(j).toBeDefined();
      // The side road is a real road: it runs on 60 m or more from the race road's edge.
      expect(Math.hypot(j.road.bx - j.road.ax, j.road.bz - j.road.az)).toBeGreaterThanOrEqual(60);
      expect(j.road.shoulder).toBeGreaterThan(6);
      expect(j.road.shoulder).toBeLessThan(9);
      // The sign is 3 to 7 m off the road's centerline, outside its 6 m width.
      const off = Math.abs((sign.x - j.road.ax) * j.road.dz - (sign.z - j.road.az) * j.road.dx);
      expect(off).toBeGreaterThan(3.5);
      expect(off).toBeLessThan(7);
      // Its face (local +z) runs along the stub, away from the junction.
      const face = { x: Math.sin(sign.yaw), z: Math.cos(sign.yaw) };
      expect(face.x * j.road.dx + face.z * j.road.dz).toBeGreaterThan(0.99);
    }
  });
});

describe('props and the road, lap-wide', () => {
  const sizes = new Map(PROP_LIBRARY.map((p) => [p.id, p.size]));
  // Things that stand at the road's edge or on it by design.
  const edge = /^(spectator|crowdBarrier|guardrail|chevronBoard|fenceRail|vulture|utilityPoleSpan)/;

  it('keeps every placed prop clear of the shoulder corridor of every stretch of road, not only its own', () => {
    for (const p of all) {
      // (A stop sign stands 3 m back from its mouth on the shoulder's slope, outside the road's asphalt.)
      if (ON_ROAD.has(p.prop) || edge.test(p.prop) || p.prop === 'stopSign') continue;
      const size = sizes.get(p.prop) ?? [1, 1, 1];
      const reach = Math.max(0.5, (Math.min(size[0], size[2]) / 2) * 0.8);
      for (const q of track.samples) {
        if (q.s > 6000) continue;
        const gap = Math.hypot(q.x - p.x, q.z - p.z) - shoulderAt(table, Math.min(q.s, 5999)).out;
        expect(
          gap,
          `${p.prop} at ${Math.round(p.s)} against the road at ${Math.round(q.s)}`,
        ).toBeGreaterThanOrEqual(reach - 0.3);
      }
    }
  });
});

describe('the start', () => {
  it('has a gantry over the road at the line, two town blocks a side set back and lamp posts, and no truss bridge', () => {
    const [gantry] = of('startGantry');
    expect(gantry).toBeDefined();
    expect(gantry!.s).toBeLessThan(80);
    expect(Math.abs(gantry!.lateral)).toBe(0);
    const blocks = of(/Storefront|roundedCorner/, 0, 80);
    expect(blocks.length).toBe(4);
    for (const b of blocks) expect(Math.abs(b.lateral)).toBeGreaterThan(14);
    // The truss bridge hung in the air and led nowhere: it is not placed (the prop stays in the library).
    expect(of('trussBridge:3')).toEqual([]);
    expect(of('lampPost', 0, 70).length).toBeGreaterThanOrEqual(6);
  });

  it('lays a paved apron under and between the blocks out past the last building and the crowd, 0 to 66 m, on both sides, then a short fade to the ground', () => {
    const paved = plan.strips.filter((p) => p.color === PROP.concrete && p.s < 100);
    for (const side of [-1, 1]) {
      const mine = paved.filter((p) => p.side === side);
      // Each piece along the road is a few bands across: together they run from the shoulder to the barriers' far side.
      const pieces = new Map<number, { from: number; to: number }>();
      for (const p of mine) {
        const piece = pieces.get(p.s) ?? { from: Infinity, to: -Infinity };
        pieces.set(p.s, { from: Math.min(piece.from, p.from), to: Math.max(piece.to, p.to) });
        expect(p.to - p.from).toBeLessThanOrEqual(5.01);
      }
      const along = [...pieces.keys()].sort((a, b) => a - b);
      expect(along.length).toBeGreaterThanOrEqual(6);
      expect(along[0]!).toBeLessThan(10);
      expect(along.at(-1)!).toBeGreaterThan(58);
      expect(along.at(-1)!).toBeLessThan(66);
      for (const piece of pieces.values()) {
        expect(piece.from).toBeLessThan(11);
        expect(piece.to).toBeGreaterThanOrEqual(34);
      }
      // No gap along the road between one piece and the next.
      for (let i = 1; i < along.length; i++)
        expect(along[i]! - along[i - 1]!).toBeLessThanOrEqual(12.6);
    }
    // The fade: 66 to 80 m, in the same width as the pavement (no wedge beyond it), its color going from
    // concrete to the lot's ground.
    const fade = plan.strips.filter(
      (p) => p.s > 66 && p.s < 80 && p.to - p.from <= 5.01 && p.side === 1,
    );
    expect(fade.length).toBeGreaterThanOrEqual(2);
    expect(Math.max(...fade.map((p) => p.to))).toBeGreaterThanOrEqual(34);
    expect(
      plan.strips.filter((p) => p.s > 80 && p.s < 400 && p.lift === 0.1 && p.width > 5),
    ).toEqual([]);
  });

  it('keeps the town at the start only: no brick blocks, lamp posts or truss bridge in the last 600 m before the line, nor on the road from the line on to town, or past 150 m at all', () => {
    for (const p of of(/Storefront|roundedCorner|^lampPost$|^trussBridge/))
      expect(p.s).toBeLessThan(150);
    const line = pieces(track.course, 'finish')[0]!.at;
    expect(of(/Storefront|roundedCorner|^lampPost$|^trussBridge/, line - 600)).toEqual([]);
    expect(of(/^trussBridge/)).toEqual([]);
  });

  it('has 13 to 20 spectators behind barriers (each the riders size now, so spaced wider), in mixed poses and shirts', () => {
    const crowd = of(/^spectator:/, 0, 80);
    expect(crowd.length).toBeGreaterThanOrEqual(13);
    expect(crowd.length).toBeLessThanOrEqual(20);
    expect(new Set(crowd.map((p) => p.prop)).size).toBeGreaterThanOrEqual(4);
    expect(new Set(crowd.map((p) => p.variant)).size).toBeGreaterThanOrEqual(4);
    expect(of('crowdBarrier', 0, 80).length).toBeGreaterThan(8);
    for (const p of crowd) expect(Math.abs(p.lateral)).toBeGreaterThan(10.5);
  });
});

describe('the straight beside the interstate', () => {
  it('has wire fence along both sides, a house and barn on the right only, and no tall towers', () => {
    const fence = plan.lines.filter(
      (l) => l.kind === 'wire' && l.points[0]!.s >= 470 && l.points[0]!.s < 1100,
    );
    expect(fence.some((l) => l.side < 0)).toBe(true);
    expect(fence.some((l) => l.side > 0)).toBe(true);
    for (const p of [...houses(460, 1100), ...of(/^barn:/, 460, 1100)])
      expect(p.lateral).toBeGreaterThan(0);
    expect(houses(460, 1100).length).toBeGreaterThanOrEqual(1);
    expect(of('latticeTower', 0, 2000)).toEqual([]);
  });

  it('stands no culvert headwall alone in the open: each has a ditch running to it or the sandy bed of a dry wash through it', () => {
    for (const h of of('culvertHeadwall')) {
      const bed = plan.strips.filter(
        (s) =>
          s.color === 0xd4c397 &&
          Math.sign(s.side) === Math.sign(h.lateral) &&
          Math.abs(s.s - h.s) < 12,
      );
      const ditch = planDetail(
        { track, field, table, strips: plan.strips, clear: () => false },
        h.s - 30,
        h.s + 30,
      ).ditches.length;
      expect(bed.length > 5 || ditch >= 2, `bed or ditch at ${h.s}`).toBe(true);
    }
  });

  it('has the highway beside it and no lone strip of asphalt beside the road (the old ramp led nowhere: the highway deck rises on its own)', () => {
    expect(plan.highway).not.toBeNull();
    // Nothing is drawn in the highway's asphalt but the highway itself.
    expect(plan.strips.filter((s) => s.color === ASPHALT_COLOR)).toEqual([]);
  });

  it('puts the overpass off to the left of the turn, behind it, bridging the cross road', () => {
    const [over] = of('highwayOverpass');
    expect(over).toBeDefined();
    expect(over!.lateral).toBeLessThan(-30);
    expect(over!.lateral).toBeGreaterThan(-80);
    expect(over!.s).toBeGreaterThan(1060);
    expect(over!.s).toBeLessThan(1140);
    expect(of('highwayOverpass')).toHaveLength(1);
  });
});

describe('the first cross road and Allendale', () => {
  it('has 6 to 8 houses on the left, 20 to 45 m back, between 1147 and 1392, none on the right', () => {
    const row = houses(1100, 1400);
    expect(left(row).length).toBeGreaterThanOrEqual(6);
    expect(left(row).length).toBeLessThanOrEqual(8);
    expect(right(row)).toEqual([]);
    for (const h of row) {
      expect(h.s).toBeGreaterThan(1140);
      expect(h.s).toBeLessThan(1400);
      expect(Math.abs(h.lateral)).toBeGreaterThan(20);
      expect(Math.abs(h.lateral)).toBeLessThan(45);
    }
  });

  it('has a canal under the road at about 1244: the bridge kit, and the channel runs out of view both ways', () => {
    const [canal] = plan.canals.filter((c) => c.s > 1100 && c.s < 1400);
    expect(canal!.s).toBeCloseTo(1244, 0);
    expect(canal!.left).toBeGreaterThanOrEqual(100);
    expect(canal!.right).toBeGreaterThanOrEqual(100);
    expect(of('concreteBridge', 1230, 1260)).toHaveLength(1);
  });

  it('has a stop sign with an arrow diamond before it, for the corner at 1395', () => {
    const stop = of('stopSign', 1100, 1400);
    expect(stop).toHaveLength(1);
    const diamond = of(/^diamondSign:arrow/, 1100, 1400);
    expect(diamond).toHaveLength(1);
    expect(diamond[0]!.s).toBeLessThan(stop[0]!.s);
  });
});

describe('the hay and homes stretch', () => {
  const row = houses(1400, 2000);
  const anchors = [1438, 1526, 1589, 1620, 1636, 1655, 1735, 1745, 1800, 1809, 1979];

  it('has the densest homes on the lap: houses on both sides, more on the left, each 15 to 50 m back', () => {
    expect(row.length).toBeGreaterThanOrEqual(12);
    expect(left(row).length).toBeGreaterThan(right(row).length);
    expect(right(row).length).toBeGreaterThanOrEqual(5);
    for (const h of row) {
      expect(Math.abs(h.lateral)).toBeGreaterThan(15);
      expect(Math.abs(h.lateral)).toBeLessThan(50);
    }
    for (const at of anchors) expect(row.some((h) => Math.abs(h.s - at) < 2)).toBe(true);
    for (const a of of('highwayOverpass')) expect(a.s).toBeLessThan(1400);
  });

  it('gives every home a shed, a yard oak, a mailbox and a gravel drive, and the fence leaves a gap', () => {
    const homes = houses(1400, 2000).length;
    expect(of('shed', 1400, 2010).length).toBeGreaterThanOrEqual(homes);
    expect(of('yardTree', 1400, 2010).length).toBeGreaterThanOrEqual(homes);
    expect(of('mailboxCluster', 1400, 2010).length).toBeGreaterThanOrEqual(homes);
    const drives = plan.strips.filter((s) => s.s > 1400 && s.s < 2000 && !s.color);
    expect(drives.length).toBeGreaterThanOrEqual(homes);
  });

  it('has utility poles along the left at about 1650 to 1700, small bridges at 1500 and 1660, and the stop sign at 1975', () => {
    const poles = plan.lines.filter(
      (l) => l.kind === 'pole' && l.points[0]!.s > 1500 && l.points[0]!.s < 1800,
    );
    expect(poles.length).toBeGreaterThanOrEqual(1);
    for (const l of poles) expect(l.side).toBe(-1);
    const bridges = of('concreteBridge', 1400, 2000).map((p) => Math.round(p.s));
    expect(bridges).toEqual([1500, 1660]);
    expect(of('stopSign', 1900, 2010)).toHaveLength(1);
    expect(of(/^diamondSign/, 1900, 2000)).toHaveLength(1);
  });

  it('has no farm gates, tractors or walnut walls', () => {
    expect(of('tractorWagon', 1400, 2000)).toEqual([]);
    expect(of('pipeGate', 1400, 2000)).toEqual([]);
  });
});

describe('the foot of the climb and the feed zone', () => {
  it('has a cluster of four houses on the left at 2352 to 2543, and a few more before it', () => {
    const cluster = left(houses(2300, 2600));
    expect(cluster).toHaveLength(4);
    expect(Math.min(...cluster.map((h) => h.s))).toBeGreaterThanOrEqual(2350);
    expect(Math.max(...cluster.map((h) => h.s))).toBeLessThanOrEqual(2545);
  });

  it('has rail fences (none on the feed tents), a gate, and no barn or hay stack', () => {
    expect(plan.lines.some((l) => l.kind === 'rail' && l.points.length > 10)).toBe(true);
    expect(of('barn:white', 2000, 2300)).toEqual([]);
    expect(of('hayStack', 2000, 2600)).toEqual([]);
    const feed = pieces(track.course, 'feed')[0]!;
    for (const l of plan.lines.filter((l) => l.kind === 'rail'))
      for (const p of l.points)
        if (p.s > feed.start - 40 && p.s < feed.end + 40) expect(l.side).toBe(-1);
  });

  it('has the transmission line over the road at 2568: lattice towers 79 m right and 153 m left, and the wires', () => {
    const towers = of('latticeTower', 2500, 2650);
    expect(towers).toHaveLength(2);
    expect(towers.map((t) => Math.round(t.lateral)).sort((a, b) => a - b)).toEqual([-153, 79]);
    for (const t of towers) expect(t.s).toBeCloseTo(2568, 0);
    expect(plan.crossings.find((c) => c.s === 2568)).toEqual({ s: 2568, right: 79, left: 153 });
  });
});

describe('the climb and the descent', () => {
  it('puts a curve diamond 40 to 70 m before the tightest bend of each open and woodland stretch', () => {
    const bends = [
      ...findBends(track, 2600, 2760, 1, 150),
      ...findBends(track, 2760, 3030, 1, 150),
      ...findBends(track, 3160, 3400, 1, 150),
    ];
    const signs = of(/^diamondSign:curve/, 2600, 3400);
    // (The feed zone's tents hold the right side up to 2640, so the first bend's sign stays off.)
    expect(signs.length).toBeGreaterThanOrEqual(2);
    for (const sign of signs) {
      const b = bends.find((x) => x.start - sign.s > 40 && x.start - sign.s < 70)!;
      expect(b).toBeDefined();
      expect(sign.prop).toBe(b.turn > 0 ? 'diamondSign:curveRight' : 'diamondSign:curveLeft');
    }
  });

  it('has unpaved side roads leaving the shoulder as gravel stubs at 2872, 2896, 2932 and 3077, alternating sides', () => {
    const stubs = [
      ...new Map(
        plan.strips
          .filter((s) => STUBS.has(Math.round(s.s)) && s.width === 3.5)
          .map((s) => [s.s, s]),
      ).values(),
    ];
    expect(stubs.map((s) => [Math.round(s.s), s.side]).sort((a, b) => a[0]! - b[0]!)).toEqual([
      [2872, 1],
      [2896, -1],
      [2932, 1],
      [3077, -1],
    ]);
    for (const stub of stubs) {
      const same = plan.strips.filter((p) => p.s === stub.s && p.width === 3.5);
      const length = Math.max(...same.map((p) => p.to)) - Math.min(...same.map((p) => p.from));
      // From the asphalt's edge, over the shoulder, a track 40 to 60 m beyond the shoulder, its last bands fading.
      expect(length - (shoulderAt(table, stub.s).out - 3.9)).toBeGreaterThanOrEqual(40);
      expect(length - (shoulderAt(table, stub.s).out - 3.9)).toBeLessThanOrEqual(60);
      expect(same.some((p) => p.color !== undefined)).toBe(true);
      expect(same.every((p) => p.width === 3.5)).toBe(true);
    }
  });

  it('has single houses at 2722 and 2833 on the right and a small group at 3179 to 3190 on the left', () => {
    expect(right(houses(2700, 2850)).map((h) => Math.round(h.s))).toEqual([2722, 2833]);
    const group = left(houses(3170, 3200));
    expect(group.map((h) => Math.round(h.s))).toEqual([3179, 3190]);
  });

  it('has outcrops on the uphill side, a cattle gate, and two vultures 40 to 60 m up, and no cut banks', () => {
    // A cut bank stood beside the road as a prop and reached across other stretches of road at the
    // switchbacks: banks are not placed (the prop stays in the library).
    expect(of('roadCut')).toEqual([]);
    expect(of(/^rockOutcrop/, 2600, 3400).length).toBeGreaterThan(2);
    // A gate stands only in a fence: the lone one at 2760 stood in the open and read as a fallen fence.
    for (const g of of('pipeGate', 2600, 3400))
      expect([2685, 3275].some((s) => Math.abs(g.s - s) < 3)).toBe(true);
    const vultures = of('vulture');
    expect(vultures).toHaveLength(2);
    for (const v of vultures) {
      const road = toWorld(track, v.s, 0).y;
      expect(v.y - road).toBeGreaterThanOrEqual(40);
      expect(v.y - road).toBeLessThanOrEqual(60);
    }
    expect(of(/^spectator:/, 3380, 3420).length).toBeGreaterThanOrEqual(3);
    expect(of('crowdBarrier', 3380, 3420).length).toBeGreaterThanOrEqual(2);
  });

  it('puts guardrail and chevrons on the outside of the sharpest descent bends that have no bales, and a barn 62 m right at 4228', () => {
    const rails = plan.lines.filter(
      (l) => l.kind === 'guard' && l.points[0]!.s > 3400 && l.points[0]!.s < 4300,
    );
    expect(rails.length).toBeGreaterThanOrEqual(2);
    for (const bale of pieces(track.course, 'bales')) {
      for (const r of rails) {
        if (r.points.some((p) => p.s > bale.from - 6 && p.s < bale.to + 6)) {
          expect(r.side).not.toBe(bale.side);
        }
      }
    }
    for (const r of rails) {
      for (const p of r.points) {
        const k = turnOf(p.s + 5);
        if (Math.abs(k) > 1 / 300) expect(r.side).toBe(-Math.sign(k));
      }
    }
    expect(of('chevronBoard', 3400, 4300).length).toBeGreaterThanOrEqual(6);
    const barn = of('barn:red', 4200, 4300);
    expect(barn).toHaveLength(1);
    expect(barn[0]!.s).toBeCloseTo(4228, 0);
    expect(barn[0]!.lateral).toBeCloseTo(62, 0);
  });
});

describe('the small valley and the creek road', () => {
  it('has six bridges: the one-lane one at 4655 with the only narrow-bridge diamond, then five more', () => {
    const narrow = of('narrowBridge');
    expect(narrow.map((b) => Math.round(b.s))).toEqual([4655]);
    const plain = of('concreteBridge', 4300, 5300).map((b) => Math.round(b.s));
    expect(plain).toEqual([4888, 4973, 5010, 5110, 5219]);
    const diamonds = of('diamondSign:narrowBridge');
    expect(diamonds).toHaveLength(1);
    expect(narrow[0]!.s - diamonds[0]!.s).toBeGreaterThan(60);
    expect(narrow[0]!.s - diamonds[0]!.s).toBeLessThan(90);
  });

  it('has almost no buildings: no produce stand or tank house, at most one house', () => {
    expect(of('produceStand')).toEqual([]);
    expect(of('tankHouse')).toEqual([]);
    expect(houses(4300, 5200).length).toBeLessThanOrEqual(1);
  });

  it('has one creek from 4640 to 5234, as a chain beside the road that crosses under each of its bridges', () => {
    const [creek, ...rest] = plan.creeks.filter((c) => c.from < 5300);
    expect(rest).toEqual([]);
    expect(creek!.from).toBe(4655);
    expect(creek!.to).toBe(5219);
    expect(creek!.crossings).toEqual([4655, 4888, 4973, 5010, 5110, 5219]);
    // Within 30 m of the road along its length; at each bridge it is under the road.
    for (let s = 4655; s <= 5219; s += 4) expect(Math.abs(creek!.lateralAt(s))).toBeLessThan(30);
    for (const b of [4888, 4973, 5010, 5110, 5219])
      expect(Math.abs(creek!.lateralAt(b))).toBeLessThan(0.5);
  });
});

describe('the run-out past the finish', () => {
  it('carries the barriers on 80 m past the line, both sides, with no spectators', () => {
    const finish = pieces(track.course, 'finish')[0]!.at;
    const barriers = of('crowdBarrier', finish + 5);
    for (const side of [-1, 1]) {
      const mine = barriers.filter((p) => Math.sign(p.lateral) === side);
      expect(mine.length).toBeGreaterThanOrEqual(8);
      expect(Math.max(...mine.map((p) => p.s))).toBeGreaterThan(finish + 60);
    }
    expect(of(/^spectator:/, finish + 5)).toEqual([]);
  });
});

describe('the last road: grass, creek trees, orchard, the dam, the canal, the school', () => {
  const finish = pieces(track.course, 'finish')[0]!.at;

  it('has a transmission line over the road at 5567 (the real 115 kV line), with its wires', () => {
    const towers = of('latticeTower', 5520, 5620);
    expect(towers).toHaveLength(2);
    expect(plan.crossings.some((c) => c.s === 5567)).toBe(true);
  });

  it('has no vineyard block among the orchard trees: it read as long green slabs from the race camera', () => {
    expect(of('vineyardBlock')).toEqual([]);
  });

  it('has the diversion dam 40 to 50 m to the left of the canal bridge, which is 50 m before the line, and the school 39 m left just past the line', () => {
    const [dam] = of('diversionDam');
    expect(dam).toBeDefined();
    expect(dam!.lateral).toBeLessThan(-40);
    expect(dam!.lateral).toBeGreaterThan(-50);
    const [canal] = plan.canals.filter((c) => c.s > 5400);
    // The Putah South Canal crosses at 5490, the real place; the line is 50 m on.
    expect(canal!.s).toBe(5490);
    expect(finish - canal!.s).toBe(50);
    expect(Math.abs(dam!.s - canal!.s)).toBeLessThan(10);
    // The dam is on the left, and the channel ends at its pool.
    expect(canal!.leftEnd).toBe('dam');
    expect(of('concreteBridge', 5440, 5540)).toHaveLength(1);
    const [school] = of('schoolBuilding');
    expect(school!.s).toBe(5545);
    expect(school!.lateral).toBeCloseTo(-39, 0);
    expect(of('sheep')).toEqual([]);
    expect(of('mileMarker', 4300, 6000)).toEqual([]);
  });

  it('keeps nothing of the finish where it stood when the line was at the end of the lap', () => {
    const was = (p: { prop: string }) =>
      /^(spectator|crowdBarrier|courseTape|popupTent|portaToilet|parkedCar|schoolBuilding|diversionDam)/.test(
        p.prop,
      );
    expect(plan.placements.filter((p) => was(p) && p.s > 5700)).toEqual([]);
  });

  it('has spectators and barriers on both sides of the last 35 m, from the canal bridge to the line', () => {
    const crowd = of(/^spectator:/, 5500, 5545);
    // The stretch is a third as long as the old finish straight: the crowd stands closer, not thinner.
    expect(crowd.length).toBeGreaterThanOrEqual(16);
    expect(crowd.length).toBeLessThanOrEqual(27);
    for (const side of [-1, 1]) {
      expect(crowd.filter((p) => Math.sign(p.lateral) === side).length).toBeGreaterThanOrEqual(8);
    }
    expect(of('crowdBarrier', 5500, 5545).length).toBeGreaterThan(4);
    // None on the bridge itself, nor beyond the line.
    expect(of(/^spectator:/, 0, 5499).filter((p) => p.s > 5470)).toEqual([]);
    expect(of(/^spectator:/, finish + 5)).toEqual([]);
  });
});

describe('the marker posts', () => {
  const stations = markerStations(track);

  it('stand only on bends, a few of the 300 a straight lap would have', () => {
    expect(stations.length).toBeGreaterThan(20);
    expect(stations.length).toBeLessThan(track.length / 20 / 2);
    for (const s of stations) {
      let tight = 0;
      for (let d = -30; d <= 30; d += track.step) {
        tight = Math.max(
          tight,
          Math.abs(track.samples[Math.round((s + d) / track.step)]?.curvature ?? 0),
        );
      }
      expect(tight).toBeGreaterThan(1 / 150);
      expect(s % 20).toBe(0);
    }
  });

  it('leave the long straights bare', () => {
    expect(stations.filter((s) => s > 100 && s < 1000)).toEqual([]);
  });
});

describe('the crowds at the riders size', () => {
  const spectators = all.filter((p) => p.prop.startsWith('spectator:'));
  const barriers = all.filter((p) => p.prop === 'crowdBarrier');

  it('keep their bodies apart: no two people closer than a person is wide', () => {
    // The widest pose, arms up, is about 1.8 m across.
    for (let i = 0; i < spectators.length; i++) {
      for (let j = i + 1; j < spectators.length; j++) {
        const [a, b] = [spectators[i]!, spectators[j]!];
        expect(Math.hypot(a.x - b.x, a.z - b.z), `${a.s} and ${b.s}`).toBeGreaterThan(1.8);
      }
    }
  });

  it('stand clear of the barrier, except the leaning ones, whose forearms rest on it', () => {
    for (const p of spectators) {
      const barrier = barriers
        .filter((q) => Math.sign(q.lateral) === Math.sign(p.lateral) && Math.abs(q.s - p.s) < 10)
        .map((q) => Math.abs(q.lateral));
      expect(barrier.length).toBeGreaterThan(0);
      const gap = Math.abs(p.lateral) - Math.min(...barrier);
      if (p.prop === 'spectator:leaning') {
        // His arm's reach from the barrier: the hands are on its top.
        expect(Math.abs(gap - leanGap(p.variant ?? 0))).toBeLessThan(0.05);
      } else {
        // Nobody else has an arm through it.
        expect(gap).toBeGreaterThanOrEqual(1.4);
      }
    }
  });
});

describe('the crowd and the town blocks street furniture', () => {
  it('keeps every spectator 0.8 m clear of a bench, a planter and a bike rack', () => {
    const blocks = all.filter((p) => furnitureOf(p.prop, buildingSeed(p.s)).length > 0);
    expect(blocks.length).toBeGreaterThan(2);
    const spectators = all.filter((p) => p.prop.startsWith('spectator:'));
    for (const block of blocks) {
      const rects = furnitureOf(block.prop, buildingSeed(block.s));
      for (const sp of spectators) {
        const [x, z] = inBlockFrame(block.x, block.z, block.yaw, sp.x, sp.z);
        for (const r of rects) {
          expect(
            distanceToRect(x, z, r),
            `${sp.prop} at ${sp.s.toFixed(0)} by the ${r.kind} of ${block.prop}`,
          ).toBeGreaterThanOrEqual(0.8);
        }
      }
    }
  });
});

describe('the climb and the descent have a county road around them', () => {
  const inClimb = (prop: string | RegExp) => of(prop, 2560, 3400);
  const inDescent = (prop: string | RegExp) => of(prop, 3400, 4300);

  it('has a mile post about every 300 m and white paddle posts about every 48 m, on the climb and the descent', () => {
    for (const where of [inClimb, inDescent]) {
      expect(where('mileMarker').length).toBeGreaterThanOrEqual(2);
      expect(where('paddlePost').length).toBeGreaterThanOrEqual(8);
    }
    for (const p of of('mileMarker', 2560, 4300)) expect(p.lateral).toBeGreaterThan(0);
    for (const p of of('paddlePost', 2560, 4300)) expect(p.lateral).toBeLessThan(0);
  });

  it('warns of the curves with advisory speed plates, of cattle at the ranch entrance, and shows a county route shield', () => {
    expect(inClimb(/^curveAdvisory:/).length).toBeGreaterThanOrEqual(1);
    expect(inDescent(/^curveAdvisory:/).length).toBeGreaterThanOrEqual(1);
    expect(of(/^curveAdvisory:/, 2560, 4300).length).toBeGreaterThanOrEqual(3);
    expect(inClimb('cattleCrossing')).toHaveLength(1);
    expect(
      inClimb('countyShield').length + inDescent('countyShield').length,
    ).toBeGreaterThanOrEqual(2);
  });

  it('puts every one of them beyond the shoulder, facing the riders coming up to it', () => {
    for (const p of of(
      /^(curveAdvisory|cattleCrossing|countyShield|paddlePost|mileMarker)/,
      2560,
      4300,
    )) {
      expect(Math.abs(p.lateral), p.prop).toBeGreaterThan(8.5);
    }
  });
});

describe('the ranch entrances on the climb', () => {
  // The herds are placed by the last pass (settle.ts), once the rocks have settled.
  const settled = settleRoadside(track, field, table, plan).placements;
  const herd = (from: number, to: number) =>
    settled.filter((p) => /^cattle:/.test(p.prop) && p.s >= from && p.s <= to);
  const near = (prop: string | RegExp, s: number, r: number) =>
    prop instanceof RegExp ? herd(s - r, s + r) : of(prop, s - r, s + r);

  it('has two, each with a double gate, a cattle guard, a trough, a stock tank and a herd of six', () => {
    for (const s of [2685, 3275]) {
      expect(near('pipeGate', s, 3), `gates at ${s}`).toHaveLength(2);
      expect(near('cattleGuard', s, 3)).toHaveLength(1);
      expect(near('waterTrough', s, 12)).toHaveLength(1);
      expect(near('stockTank', s, 14)).toHaveLength(1);
      expect(near(/^cattle:/, s, 40)).toHaveLength(6);
    }
  });

  it('keeps the cattle inside the fence line beyond the road and off the gates', () => {
    for (const p of herd(2560, 3400)) {
      expect(Math.abs(p.lateral), p.prop).toBeGreaterThan(12);
      expect(Math.abs(p.lateral), p.prop).toBeLessThan(36);
    }
  });

  it('fences the open stretches of the climb with wire', () => {
    const track = withRunOut(loadTrack('winters'));
    const lines = planLines(track, createTerrainField(track), sceneryFor(track.course), []);
    const wire = lines.filter((l) => l.kind === 'wire');
    const covered = (s: number): boolean =>
      wire.some((l) => l.points.some((p) => Math.abs(p.s - s) < 12));
    for (const s of [2640, 3060, 3300]) expect(covered(s), `wire at ${s}`).toBe(true);
  });
});

describe('the landmarks of the empty stretches', () => {
  it('has a radio mast on the climb, well off the road, and a hay barn and a fruit stand on the descent', () => {
    const [mast] = of('radioMast', 2560, 3400);
    expect(mast).toBeDefined();
    expect(Math.abs(mast!.lateral)).toBeGreaterThan(40);
    expect(of('radioMast')).toHaveLength(1);
    const [barn] = of('hayBarn', 3400, 4300);
    const [stand] = of('fruitStand', 3400, 4300);
    expect(barn).toBeDefined();
    expect(stand).toBeDefined();
    expect(Math.abs(stand!.lateral)).toBeLessThan(20);
    expect(Math.abs(barn!.lateral)).toBeGreaterThan(30);
  });
});

describe('boulders, groves and the dry washes of the empty stretches', () => {
  it('has clusters of boulders (six or more rocks each) on the climb and the descent, none single', () => {
    for (const [a, b] of [
      [2560, 3400],
      [3400, 4300],
    ] as const)
      expect(of(/^boulderCluster:/, a, b).length).toBeGreaterThanOrEqual(5);
  });

  it('has a dry wash on each stretch: a headwall either side of the road and a sandy bed winding away from each', () => {
    for (const s of [2735, 3615]) {
      const heads = of('culvertHeadwall', s - 5, s + 5);
      expect(heads.map((h) => Math.sign(h.lateral)).sort()).toEqual([-1, 1]);
      for (const side of [-1, 1]) {
        const bed = plan.strips.filter(
          (st) => st.color === 0xd4c397 && st.side === side && Math.abs(st.s - s) < 12,
        );
        expect(bed.length, `bed at ${s} side ${side}`).toBeGreaterThan(5);
      }
    }
  });
});

describe('the finish town, where the race camera sees it', () => {
  it('has four tents and five portable toilets at the line, just behind the barriers, drawn at the riders scale', () => {
    const tents = of(/^popupTent:/, 5500, 5560);
    const toilets = of(/^portaToilet:/, 5500, 5560);
    expect(tents).toHaveLength(4);
    expect(toilets).toHaveLength(5);
    for (const p of [...tents, ...toilets]) {
      expect(p.lateral).toBeGreaterThan(12);
      expect(p.lateral).toBeLessThan(20);
      expect(SCALED_FLAT.has(p.prop), p.prop).toBe(true);
    }
  });

  it('keeps the orchard trees off the ground the tents and toilets stand on', () => {
    for (const p of of(/^(popupTent|portaToilet):/, 5500, 5560)) {
      expect(
        plan.footprints.some((f) => Math.hypot(f.x - p.x, f.z - p.z) < 1),
        p.prop,
      ).toBe(true);
    }
  });
});
