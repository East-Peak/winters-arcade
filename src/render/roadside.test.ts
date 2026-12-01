import { describe, expect, it } from 'vitest';
import { pieces } from '../track';
import { loadTrack, toWorld } from '../track';
import { PROP_LIBRARY } from './props/index';
import { OVERPASS_HALF_LENGTH } from './props/structures';
import { findBends, gameplayAvoid, markerStations, ON_ROAD, planRoadside } from './roadside';
import { sceneryFor } from './sceneryRecipes';
import { shoulderAt } from './sceneryZones';
import { createTerrainField } from './terrainField';

const track = loadTrack('winters');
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
    const known = new Set([...PROP_LIBRARY.map((p) => p.id), 'fenceRun']);
    for (const p of all) {
      const id = p.prop.startsWith('spectator:') ? p.prop : p.prop;
      expect(known.has(id)).toBe(true);
    }
  });

  it('are the same every time', () => {
    expect(planRoadside(track, field, table, BALES)).toEqual(plan);
  });

  it('stay off the rideable shoulder, bar the bridge kits and the gantry that frame the road', () => {
    for (const p of all) {
      if (ON_ROAD.has(p.prop)) continue;
      if (p.prop === 'vulture') continue;
      const out = shoulderAt(table, p.s).out;
      expect(Math.abs(p.lateral)).toBeGreaterThanOrEqual(out + 1 - 1e-6);
    }
  });

  it('stand on the ground they are placed on', () => {
    for (const p of all) {
      if (p.prop === 'vulture' || ON_ROAD.has(p.prop)) continue;
      // A canal stands on the highest ground along it, so its water stays above the ground.
      if (p.prop === 'canalSegment')
        expect(p.y).toBeGreaterThanOrEqual(field.heightAt(p.x, p.z) - 0.2);
      else expect(p.y).toBeCloseTo(field.heightAt(p.x, p.z) - 0.05, 6);
    }
  });

  it('keep clear of the feed tents, the arches and the bale rows', () => {
    for (const a of gameplayAvoid(track, BALES)) {
      for (const p of all) {
        if (ON_ROAD.has(p.prop) || p.prop.startsWith('spectator') || p.prop === 'crowdBarrier')
          continue;
        if (p.s < a.from || p.s > a.to) continue;
        if (a.side !== 0 && Math.sign(p.lateral) !== a.side) continue;
        expect(Math.abs(p.lateral)).toBeGreaterThanOrEqual(a.within);
      }
    }
  });
});

describe('the start', () => {
  it('has a gantry over the road at the line, two town blocks a side-set-back, and a truss bridge 40 to 60 m off', () => {
    const [gantry] = of('startGantry');
    expect(gantry).toBeDefined();
    expect(gantry!.s).toBeLessThan(80);
    expect(Math.abs(gantry!.lateral)).toBe(0);
    const blocks = of(/Storefront|roundedCorner/, 0, 80);
    expect(blocks.length).toBe(4);
    for (const b of blocks) expect(Math.abs(b.lateral)).toBeGreaterThan(14);
    const [bridge] = of('trussBridge:3');
    // Clear of the town blocks (which end by 54 m) so it shows from the grid.
    expect(bridge!.s - 60).toBeGreaterThan(54);
    expect(Math.abs(bridge!.lateral)).toBeGreaterThanOrEqual(40);
    expect(Math.abs(bridge!.lateral)).toBeLessThanOrEqual(60);
    expect(of('lampPost', 0, 70).length).toBeGreaterThanOrEqual(6);
  });

  it('has 20 to 30 spectators behind barriers, in mixed poses and shirts', () => {
    const crowd = of(/^spectator:/, 0, 80);
    expect(crowd.length).toBeGreaterThanOrEqual(20);
    expect(crowd.length).toBeLessThanOrEqual(30);
    expect(new Set(crowd.map((p) => p.prop)).size).toBe(3);
    expect(new Set(crowd.map((p) => p.variant)).size).toBeGreaterThanOrEqual(4);
    expect(of('crowdBarrier', 0, 80).length).toBeGreaterThan(8);
    for (const p of crowd) expect(Math.abs(p.lateral)).toBeGreaterThan(10.5);
  });
});

describe('the valley floor and the interchange', () => {
  it('has wire fence along both sides with gaps at the farm drives', () => {
    const fence = of('fenceRun', 80, 1100);
    expect(fence.filter((p) => p.lateral > 0).length).toBeGreaterThan(40);
    expect(fence.filter((p) => p.lateral < 0).length).toBeGreaterThan(40);
    const farms = of(/^barn:/, 100, 1100);
    expect(farms.length).toBeGreaterThanOrEqual(2);
    for (const farm of farms) {
      const near = fence.filter(
        (f) => Math.sign(f.lateral) === Math.sign(farm.lateral) && Math.abs(f.s - (farm.s - 6)) < 4,
      );
      expect(near).toHaveLength(0);
    }
  });

  it('has a farmstead about every 350 m, alternating sides, set 40 to 70 m back', () => {
    const barns = of(/^barn:/, 100, 1100).sort((a, b) => a.s - b.s);
    expect(barns.length).toBeGreaterThanOrEqual(2);
    barns.forEach((b, i) => {
      // The nearest wall is 28 to 40 m back from the road's edge (the barn is 18.7 m through).
      const nearWall = Math.abs(b.lateral) - 18.7 / 2 - 3.5;
      expect(nearWall).toBeGreaterThanOrEqual(28);
      expect(nearWall).toBeLessThanOrEqual(40);
      if (i > 0) {
        expect(Math.sign(b.lateral)).not.toBe(Math.sign(barns[i - 1]!.lateral));
        expect(b.s - barns[i - 1]!.s).toBeGreaterThan(250);
        expect(b.s - barns[i - 1]!.s).toBeLessThan(450);
      }
    });
    expect(of('grainBin', 100, 1100).length).toBe(barns.length);
    for (const bin of of('grainBin', 100, 1100)) {
      const barn = barns.find((b) => Math.abs(b.s - bin.s) < 30)!;
      expect(Math.abs(bin.lateral - barn.lateral)).toBeLessThan(1);
    }
    expect(of('mailboxCluster', 100, 1100).length).toBeGreaterThanOrEqual(barns.length);
    expect(of('tractorWagon', 100, 1100).length).toBeGreaterThanOrEqual(1);
    expect(of('haulingTruck').length).toBe(1);
  });

  it('has the pole line down one side, lattice towers every 250 m along the interstate to the left, and the bank', () => {
    const poles = of('utilityPoleSpan', 80, 1100);
    expect(poles.length).toBeGreaterThan(20);
    expect(new Set(poles.map((p) => Math.sign(p.lateral))).size).toBe(1);
    const towers = of('latticeTower');
    expect(towers.length).toBeGreaterThanOrEqual(3);
    const bank = plan.banks[0]!;
    // 20 m beyond the bank's far foot (24.6 m from its middle).
    for (const t of towers) expect(Math.abs(t.lateral)).toBeCloseTo(bank.lateral + 24.6 + 20, 0);
    for (const t of towers) expect(t.lateral).toBeLessThan(0);
    expect(bank.lateral).toBeGreaterThanOrEqual(95);
    expect(bank.lateral).toBeLessThanOrEqual(120);
    const spans = towers.map((t) => t.s).sort((a, b) => a - b);
    for (let i = 1; i < spans.length; i++) expect(spans[i]! - spans[i - 1]!).toBeLessThan(260);
    expect(bank.to - bank.from).toBeGreaterThan(900);
  });

  it('puts the overpass off to the side, not over the race road, with signs before the main bend', () => {
    const [over] = of('highwayOverpass');
    expect(over).toBeDefined();
    expect(Math.abs(over!.lateral)).toBeGreaterThanOrEqual(95);
    expect(Math.abs(over!.lateral)).toBeLessThanOrEqual(120);
    expect(over!.s).toBeGreaterThan(1100);
    expect(over!.s).toBeLessThan(1250);
    const stop = of('stopSign', 1100, 1400);
    expect(stop).toHaveLength(1);
    const diamond = of(/^diamondSign:arrow/, 1100, 1400);
    expect(diamond).toHaveLength(1);
    expect(diamond[0]!.s).toBeLessThan(stop[0]!.s);
    expect(of('highwaySign')).toHaveLength(1);
    expect(of('ditchSegment')).toHaveLength(1);
  });

  it('leaves a gap in the interstate bank as long as the overpass prop, so the two never overlap', () => {
    const [over] = of('highwayOverpass');
    const gap = plan.banks.find((b) => b.gap)!.gap!;
    expect(gap[0]).toBeCloseTo(over!.s - OVERPASS_HALF_LENGTH, 6);
    expect(gap[1]).toBeCloseTo(over!.s + OVERPASS_HALF_LENGTH, 6);
  });
});

describe('the orchard wall and the foothills', () => {
  it('has farm gates, standpipes, a tractor and wagon, and a stop sign with a diamond at the end', () => {
    expect(of('pipeGate', 1400, 2000).length).toBeGreaterThanOrEqual(2);
    expect(of('standpipe', 1400, 2000).length).toBeGreaterThanOrEqual(2);
    expect(of('tractorWagon', 1400, 2000)).toHaveLength(1);
    expect(of('stopSign', 1900, 2000)).toHaveLength(1);
    expect(of(/^diamondSign/, 1900, 2000)).toHaveLength(1);
  });

  it('has rail fences, a pipe gate, a weathered barn with a hay stack and a culvert headwall; none on the feed tents', () => {
    expect(of('fenceRail', 2000, 2600).length).toBeGreaterThan(20);
    expect(of('barn:white', 2000, 2300)).toHaveLength(1);
    expect(of('hayStack', 2000, 2300)).toHaveLength(1);
    expect(of('culvertHeadwall', 2000, 2300)).toHaveLength(1);
    const feed = pieces(track.course, 'feed')[0]!;
    for (const p of of('fenceRail', feed.start - 40, feed.end + 40))
      expect(p.lateral).toBeLessThan(0);
  });
});

describe('the climb and the descent', () => {
  it('puts a curve diamond 40 to 70 m before each of the three tightest bends', () => {
    const bends = findBends(track, 2600, 3400, 3, 150);
    const signs = of(/^diamondSign:curve/, 2600, 3400);
    expect(signs).toHaveLength(3);
    for (const b of bends) {
      const before = signs.filter((s) => b.start - s.s > 40 && b.start - s.s < 70);
      expect(before.length).toBe(1);
      expect(before[0]!.prop).toBe(b.turn > 0 ? 'diamondSign:curveRight' : 'diamondSign:curveLeft');
    }
  });

  it('has road cuts and outcrops on the uphill side, a cattle gate, and two vultures 40 to 60 m up', () => {
    const cuts = of('roadCut');
    expect(cuts.length).toBeGreaterThanOrEqual(2);
    for (const c of cuts) {
      const side = Math.sign(c.lateral);
      const up = toWorld(track, c.s, side * 30);
      const down = toWorld(track, c.s, -side * 30);
      expect(field.heightAt(up.x, up.z)).toBeGreaterThanOrEqual(field.heightAt(down.x, down.z));
    }
    expect(of(/^rockOutcrop/, 2600, 3400).length).toBeGreaterThan(2);
    expect(of('pipeGate', 2600, 3400)).toHaveLength(1);
    const vultures = of('vulture');
    expect(vultures).toHaveLength(2);
    for (const v of vultures) {
      const road = toWorld(track, v.s, 0).y;
      expect(v.y - road).toBeGreaterThanOrEqual(40);
      expect(v.y - road).toBeLessThanOrEqual(60);
    }
    expect(of(/^spectator:/, 3380, 3420).length).toBeGreaterThanOrEqual(4);
    expect(of('crowdBarrier', 3380, 3420).length).toBeGreaterThanOrEqual(2);
  });

  it('puts guardrail and chevrons on the outside of the sharpest descent bends that have no bales', () => {
    const rails = of('guardrail', 3400, 4300);
    expect(rails.length).toBeGreaterThan(3);
    for (const bale of pieces(track.course, 'bales')) {
      for (const r of rails) {
        if (r.s > bale.from - 10 && r.s < bale.to + 10) {
          expect(Math.sign(r.lateral)).not.toBe(bale.side);
        }
      }
    }
    // On the outside: the road turns away from the side the rail stands on.
    for (const r of rails) {
      const k = turnOf(r.s + 5);
      if (Math.abs(k) > 1 / 300) expect(Math.sign(r.lateral)).toBe(-Math.sign(k));
    }
    expect(of('chevronBoard', 3400, 4300).length).toBeGreaterThanOrEqual(6);
  });
});

describe('the small valley and the creek road', () => {
  it('has two narrow concrete bridges at the lowest points, with diamonds before them', () => {
    const bridges = of('concreteBridge', 4300, 5200);
    expect(bridges).toHaveLength(2);
    for (const b of bridges) {
      const here = toWorld(track, b.s, 0).y;
      for (let ds = -40; ds <= 40; ds += 5)
        expect(toWorld(track, b.s + ds, 0).y).toBeGreaterThanOrEqual(here - 1e-6);
      expect(of('diamondSign:narrowBridge').some((d) => b.s - d.s > 60 && b.s - d.s < 90)).toBe(
        true,
      );
    }
    expect(of('farmhouse', 4300, 5200)).toHaveLength(3);
    for (const h of of('farmhouse', 4300, 5200)) {
      const back = Math.abs(h.lateral) - 12.25 / 2 - 3.5;
      expect(back).toBeGreaterThanOrEqual(20);
      expect(back).toBeLessThanOrEqual(35);
    }
    const stand = of('produceStand')[0]!;
    expect(Math.abs(stand.lateral) - 3.1 / 2 - 3.5).toBeGreaterThanOrEqual(9);
    expect(Math.abs(stand.lateral) - 3.1 / 2 - 3.5).toBeLessThanOrEqual(12);
    expect(of('produceStand')).toHaveLength(1);
    expect(of('tankHouse')).toHaveLength(1);
  });

  it('has a canal about 120 m before the finish with a bridge over it, mile markers, a school and sheep', () => {
    const finish = pieces(track.course, 'finish')[0]!.at;
    const canal = of('canalSegment');
    expect(canal).toHaveLength(2);
    expect(Math.sign(canal[0]!.lateral)).not.toBe(Math.sign(canal[1]!.lateral));
    for (const c of canal) {
      expect(finish - c.s).toBeGreaterThan(100);
      expect(finish - c.s).toBeLessThan(140);
    }
    expect(of('concreteBridge', 5800, 5985)).toHaveLength(1);
    expect(of('mileMarker', 5200, 6000).length).toBeGreaterThanOrEqual(4);
    expect(of('schoolBuilding')).toHaveLength(1);
    const school = of('schoolBuilding')[0]!;
    expect(Math.abs(school.lateral) - 12.7 / 2 - 3.5).toBeGreaterThanOrEqual(20);
    expect(Math.abs(school.lateral) - 12.7 / 2 - 3.5).toBeLessThanOrEqual(35);
    const sheep = of('sheep');
    expect(sheep.length).toBeGreaterThanOrEqual(6);
    expect(sheep.length).toBeLessThanOrEqual(8);
  });

  it('has 30 to 40 spectators and barriers along the last 120 m', () => {
    const crowd = of(/^spectator:/, 5860, 5990);
    expect(crowd.length).toBeGreaterThanOrEqual(30);
    expect(crowd.length).toBeLessThanOrEqual(40);
    expect(of('crowdBarrier', 5860, 5990).length).toBeGreaterThan(10);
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
