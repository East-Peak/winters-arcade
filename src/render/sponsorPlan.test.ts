import { beforeAll, describe, expect, it } from 'vitest';
import { loadTrack, pieces, toWorld } from '../track';
import { rosterFor } from '../track/courses/sponsors';
import { atlasLayout } from './sponsorAtlas';
import { distanceTo, obstaclesOf } from './keepOut';
import { PERSON_SCALE } from './personBody';
import { withRunOut } from './runout';
import { createTerrainField } from './terrainField';
import { surfaceAt } from './terrainMesh';
import { planWorld } from './worldPlan';
import { archLines, planSigns, surpriseLine, type Sign, type SignPlan } from './sponsorPlan';

const track = withRunOut(loadTrack('winters'));
const field = createTerrainField(track);
const world = planWorld(track, field, 1.5);
const roster = rosterFor('winters')!;
const rows = new Set(atlasLayout(roster).rows.map((r) => r.key));
const trees = world.treeLists.flat();
const input = {
  track,
  roster,
  placements: world.roadside.placements,
  strips: world.roadside.strips,
  footprints: world.roadside.footprints,
  roadGaps: world.roadside.roadGaps,
  trees,
  groundAt: (x: number, z: number) => surfaceAt(field, x, z) - 0.05,
};

let plan: SignPlan;
beforeAll(() => {
  plan = planSigns(input);
});

const kind = (k: Sign['kind']): Sign[] => plan.signs.filter((s) => s.kind === k);
/** Metres from the middle of the road to (x, z). */
const offRoad = (x: number, z: number): number =>
  Math.min(...track.samples.map((p) => Math.hypot(p.x - x, p.z - z)));
const normalOf = (q: { ax: number; az: number }): [number, number] => [-q.az, q.ax];

describe('where the sponsor boards stand on the Winters lap', () => {
  it('puts about a dozen boards on the lap (the strips under arches and feed boards are extra), and a bare course gets none', () => {
    const boards = plan.signs.filter((s) => s.kind !== 'arch' && s.kind !== 'feed');
    expect(boards.length).toBeGreaterThanOrEqual(8);
    expect(boards.length).toBeLessThanOrEqual(14);
    expect(plan.signs.length).toBeLessThanOrEqual(20);
    const bare = planSigns({ ...input, track: loadTrack('slice'), placements: [], trees: [] });
    expect(bare.signs.filter((s) => s.kind === 'barrier')).toEqual([]);
  });

  it('letters only rows the atlas has, on faces of a sensible size', () => {
    for (const sign of plan.signs) {
      expect(sign.quads.length).toBeGreaterThan(0);
      for (const q of sign.quads) {
        expect(rows.has(q.row)).toBe(true);
        expect(q.width).toBeGreaterThan(0.3);
        expect(q.height).toBeGreaterThan(0.2);
        expect(Math.hypot(q.ax, q.az)).toBeCloseTo(1, 6);
        expect([q.x, q.y, q.z].every(Number.isFinite)).toBe(true);
      }
    }
  });

  it('letters crowd barriers at the start and at the finish, alternating the presenter and a sponsor', () => {
    const boards = kind('barrier');
    expect(boards.length).toBeGreaterThanOrEqual(5);
    const gantry = input.placements.find((p) => p.prop === 'startGantry')!;
    const line = pieces(track.course, 'finish')[0]!.at;
    for (const b of boards) {
      const near = Math.min(Math.abs(b.at.s - gantry.s), Math.abs(b.at.s - line));
      expect(near).toBeLessThan(100);
      // It stands on a barrier of the plan.
      expect(
        input.placements.some(
          (p) =>
            p.prop === 'crowdBarrier' && Math.hypot(p.x - b.at.x, p.z - b.at.z) < 6 * PERSON_SCALE,
        ),
      ).toBe(true);
    }
    const order = [...boards].sort((a, b) => a.at.s - b.at.s || a.at.x - b.at.x);
    const faces = order.map((b) => b.quads[0]!.row);
    expect(faces.filter((r) => r === 'presenter').length).toBeGreaterThanOrEqual(2);
    expect(new Set(faces.filter((r) => r !== 'presenter')).size).toBeGreaterThanOrEqual(2);
  });

  it('turns every barrier board to the road and holds it just off the barrier, low, in front of the banner', () => {
    for (const b of kind('barrier')) {
      const q = b.quads[0]!;
      const road = toWorld(track, b.at.s, 0);
      const n = normalOf(q);
      expect(n[0] * (road.x - q.x) + n[1] * (road.z - q.z)).toBeGreaterThan(0);
      expect(q.y - toWorld(track, b.at.s, 0).y).toBeLessThan(3);
      expect(q.height).toBeLessThan(1.4 * PERSON_SCALE);
    }
  });

  it('puts the presenter on both faces of the gantry banner, above the riders and over its white band', () => {
    const [gantry, ...more] = kind('gantry');
    expect(more).toEqual([]);
    expect(gantry!.quads).toHaveLength(2);
    const [front, back] = gantry!.quads as [Sign['quads'][number], Sign['quads'][number]];
    expect(front.row).toBe('band');
    expect(back.row).toBe('band');
    const [a, b] = [normalOf(front), normalOf(back)];
    expect(a[0] * b[0] + a[1] * b[1]).toBeCloseTo(-1, 6);
    const g = input.placements.find((p) => p.prop === 'startGantry')!;
    expect(front.y - g.y).toBeGreaterThan(6.5);
    expect(front.width).toBeLessThan(7.2);
    expect(Math.hypot(front.x - g.x, front.z - g.z)).toBeLessThan(0.5);
  });

  it('strings the sponsors across Main Street before the gantry and the presenter after it, over the road', () => {
    const banners = kind('street');
    expect(banners.map((b) => b.quads[0]!.row)).toEqual(['streetSponsors', 'street']);
    const g = input.placements.find((p) => p.prop === 'startGantry')!;
    expect(banners[0]!.at.s).toBeLessThan(g.s);
    expect(banners[1]!.at.s).toBeGreaterThan(g.s);
    for (const b of banners) {
      expect(b.quads).toHaveLength(2);
      const road = toWorld(track, b.at.s, 0);
      for (const q of b.quads) {
        expect(q.y - road.y).toBeGreaterThan(4.5);
        expect(q.width).toBeGreaterThan(12);
        expect(Math.hypot(q.x - road.x, q.z - road.z)).toBeLessThan(2.5);
      }
    }
  });

  it('hangs a "presented by" strip under each arch across the road, on both faces, and leaves the kite to its own banner', () => {
    const arches = kind('arch');
    const lines = archLines(track.course, roster).filter((l) => l.kind !== 'kite');
    expect(arches).toHaveLength(lines.length);
    arches.forEach((a, i) => {
      expect(a.quads.map((q) => q.row)).toEqual([lines[i]!.row, lines[i]!.row]);
      const road = toWorld(track, a.at.s, 0);
      for (const q of a.quads) {
        expect(q.y - road.y).toBeGreaterThan(3.6);
        expect(q.y - road.y).toBeLessThan(4.45);
        expect(q.width).toBeLessThanOrEqual(9.5);
      }
    });
  });

  it('hangs a partner strip under each of the feed zone boards, a different partner to each', () => {
    const feeds = kind('feed');
    expect(feeds).toHaveLength(2);
    expect(feeds.map((f) => f.quads[0]!.row)).toEqual(['partner0', 'partner1']);
  });

  it('stands two boards before the summit and the kite, the presenter over the next partners', () => {
    const boards = kind('roadside');
    expect(boards).toHaveLength(2);
    const anchors = [pieces(track.course, 'kom')[0]!.at, pieces(track.course, 'kite')[0]!.at];
    boards.forEach((b, i) => {
      expect(b.at.s).toBeLessThan(anchors[i]!);
      expect(anchors[i]! - b.at.s).toBeLessThan(125);
      expect(b.quads.map((q) => q.row)).toEqual(['presenter', `partner${i + 2}`, 'back']);
    });
  });

  it('keeps every free-standing board off the road, off the riding line and clear of everything placed', () => {
    const freeStanding = [...kind('roadside'), ...kind('van')];
    expect(freeStanding.length).toBeGreaterThanOrEqual(3);
    const boxes = obstaclesOf(track, input.placements, input.strips);
    const cups = pieces(track.course, 'cup').map((c) => toWorld(track, c.at, c.d));
    for (const sign of freeStanding) {
      const { x, z } = sign.at;
      expect(offRoad(x, z)).toBeGreaterThan(6);
      for (const o of boxes) expect(distanceTo(o, x, z)).toBeGreaterThan(2);
      for (const p of input.placements) expect(Math.hypot(p.x - x, p.z - z)).toBeGreaterThan(2);
      for (const t of trees) expect(Math.hypot(t.x - x, t.z - z)).toBeGreaterThan(2);
      for (const c of cups) expect(Math.hypot(c.x - x, c.z - z)).toBeGreaterThan(4);
      for (const f of input.footprints) expect(Math.hypot(f.x - x, f.z - z)).toBeGreaterThan(f.r);
      for (const post of sign.posts) expect(offRoad(post.x, post.z)).toBeGreaterThan(5.5);
    }
  });

  it('stands boards the way the ground lies: the posts in the ground, near the road level', () => {
    for (const sign of kind('roadside')) {
      for (const post of sign.posts) {
        expect(post.y0).toBeCloseTo(input.groundAt(post.x, post.z) - 0.1, 6);
        expect(post.y1).toBeGreaterThan(post.y0 + 1.5);
      }
    }
  });

  it('parks one van near the finish, off the road and facing along it, with the presenter on a board above it', () => {
    const { van } = plan;
    expect(van).not.toBeNull();
    const line = pieces(track.course, 'finish')[0]!.at;
    const [vans] = kind('van');
    expect(vans!.at.s).toBeGreaterThan(line - 130);
    expect(vans!.at.s).toBeLessThan(line + 10);
    expect(vans!.quads[0]!.row).toBe('presenter');
    expect(offRoad(van!.x, van!.z)).toBeGreaterThan(12);
  });

  it('is the same plan every time', () => {
    expect(planSigns(input)).toEqual(plan);
  });
});

describe('whose name goes where', () => {
  const lines = archLines(track.course, roster);

  it('puts the presenter under the finish and the sponsors, in lap order, round the primes, the summit and the kite', () => {
    const finish = lines.filter((l) => l.kind === 'finish');
    expect(finish.map((l) => l.row)).toEqual(['byPresenter']);
    const turns = lines.filter((l) => l.kind !== 'finish');
    expect(turns.map((l) => l.kind)).toEqual(['prime', 'kom', 'prime', 'kite']);
    expect(turns.map((l) => l.row)).toEqual(['by0', 'by1', 'by2', 'by0']);
    expect(turns.map((l) => l.at)).toEqual([...turns.map((l) => l.at)].sort((a, b) => a - b));
  });

  it('is the same on every call, and shares nothing with the course it reads', () => {
    expect(archLines(track.course, roster)).toEqual(lines);
    const before = JSON.stringify(track.course);
    archLines(track.course, roster);
    expect(JSON.stringify(track.course)).toBe(before);
  });

  it('gives a surprise prime a sponsor by where it falls, the same each time, every sponsor in turn', () => {
    expect(surpriseLine(roster, 1234)).toBe(surpriseLine(roster, 1234));
    const seen = new Set([0, 10, 20, 30].map((at) => surpriseLine(roster, at)));
    expect(seen).toEqual(new Set(['by0', 'by1', 'by2']));
  });

  it('names nobody when the roster has no sponsors', () => {
    const none = { ...roster, sponsors: [] };
    expect(archLines(track.course, none).map((l) => l.row)).toEqual(['byPresenter']);
    expect(surpriseLine(none, 5)).toBeNull();
  });
});
