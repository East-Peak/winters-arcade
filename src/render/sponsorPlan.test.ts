import { beforeAll, describe, expect, it } from 'vitest';
import { loadTrack, pieces, toWorld } from '../track';
import { rosterFor, type Roster } from '../track/courses/sponsors';
import { signGeometry } from './sponsorMesh';
import { atlasLayout, sponsorColors } from './sponsorAtlas';
import { COURSE_LOGOS } from './courseAtlas.generated';
import { besideIn, PX_PER_M, tilesIn } from './sponsorLook';
import { PerspectiveCamera, Vector3 } from 'three';
import { cameraPose, LANDSCAPE_RIG, PORTRAIT_RIG } from './camera';
import { flybyPose } from './flyby';
import { gridSpot } from '../game/grid';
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

/** The same names with no club look: the lettered, red-blue-teal boards a course with no brand gets. */
const bare = { presenter: roster.presenter, sponsors: roster.sponsors, partners: roster.partners };

let plan: SignPlan;
let bareplan: SignPlan;
beforeAll(() => {
  plan = planSigns(input);
  bareplan = planSigns({ ...input, roster: bare });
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
    expect(boards.length).toBeLessThanOrEqual(16);
    expect(plan.signs.length).toBeLessThanOrEqual(24);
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

  it('letters the downtown barriers with the three sponsors in turn, three boards a side, and the finish straight with the presenter and the partners', () => {
    const boards = kind('barrier');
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
    const town = boards.filter((b) => Math.abs(b.at.s - gantry.s) < 100);
    const finish = boards.filter((b) => Math.abs(b.at.s - line) < 100);
    expect(town).toHaveLength(6);
    // Three a side.
    const sideOf = (b: Sign): number => {
      const road = toWorld(track, b.at.s, 0);
      const q = b.quads[0]!;
      return Math.sign(
        (q.x - road.x) * Math.cos(road.heading) + (q.z - road.z) * Math.sin(road.heading),
      );
    };
    expect(town.filter((b) => sideOf(b) > 0)).toHaveLength(3);
    expect(town.filter((b) => sideOf(b) < 0)).toHaveLength(3);
    const ordered = [...town].sort((a, b) => a.at.s - b.at.s).map((b) => b.quads[0]!.row);
    expect(new Set(ordered)).toEqual(new Set(['sponsor0', 'sponsor1', 'sponsor2']));
    ordered.forEach((r, i) => i > 0 && expect(r).not.toBe(ordered[i - 1]));
    const faces = [...finish].sort((a, b) => a.at.s - b.at.s).map((b) => b.quads[0]!.row);
    expect(faces.filter((r) => r === 'presenter')).toHaveLength(2);
    expect(faces.filter((r) => r.startsWith('partner'))).toHaveLength(4);
    // Every board as tall as the finish ones, which read well; a partner's tile is four to one.
    expect(new Set(boards.map((b) => b.quads[0]!.height.toFixed(3))).size).toBe(1);
    for (const b of boards) {
      const q = b.quads[0]!;
      expect(q.width / q.height).toBeCloseTo(q.row.startsWith('partner') ? 4 : 8, 6);
    }
  });

  it('turns every barrier board to the road and holds it just off the barrier, low, in front of the banner', () => {
    for (const b of kind('barrier')) {
      const q = b.quads[0]!;
      const road = toWorld(track, b.at.s, 0);
      const n = normalOf(q);
      expect(n[0] * (road.x - q.x) + n[1] * (road.z - q.z)).toBeGreaterThan(0);
      expect(q.y - toWorld(track, b.at.s, 0).y).toBeLessThan(3);
      expect(q.height).toBeLessThan(1.4 * PERSON_SCALE);
      // At least 8 cm proud of the barrier's own banner (a hand thick: 0.022 of the riders' size from its middle).
      const barrier = input.placements.find(
        (p) =>
          p.prop === 'crowdBarrier' && Math.hypot(p.x - b.at.x, p.z - b.at.z) < 6 * PERSON_SCALE,
      )!;
      const proud = n[0] * (q.x - barrier.x) + n[1] * (q.z - barrier.z) - 0.022 * PERSON_SCALE;
      expect(proud).toBeGreaterThanOrEqual(0.08);
    }
  });

  it('stands a lettered board on top of the gantry truss: the presenter on both faces, seven metres wide, a metre tall, clear of the band and the bunting', () => {
    const [gantry, ...more] = kind('gantry');
    expect(more).toEqual([]);
    expect(gantry!.quads).toHaveLength(2);
    const [front, back] = gantry!.quads as [Sign['quads'][number], Sign['quads'][number]];
    expect(front.row).toBe('gantry');
    expect(back.row).toBe('gantry');
    const [a, b] = [normalOf(front), normalOf(back)];
    expect(a[0] * b[0] + a[1] * b[1]).toBeCloseTo(-1, 6);
    const g = input.placements.find((p) => p.prop === 'startGantry')!;
    // The gantry's white band tops out at 7.5 m (its red edge at 7.4): the board stands on it, not over it.
    expect(front.y - front.height / 2 - g.y).toBeGreaterThanOrEqual(7.5);
    expect(front.width).toBeGreaterThanOrEqual(6.8);
    expect(front.width).toBeLessThanOrEqual(8);
    expect(front.height).toBeGreaterThanOrEqual(0.85);
    expect(front.height).toBeLessThanOrEqual(1.1);
    // Both faces at least 8 cm off the gantry's plane.
    const along = [Math.sin(g.yaw), Math.cos(g.yaw)] as const;
    for (const q of [front, back]) {
      const off = Math.abs((q.x - g.x) * along[0] + (q.z - g.z) * along[1]);
      expect(off).toBeGreaterThanOrEqual(0.08);
    }
    // It stands on two short posts that reach down to the white board's top.
    expect(gantry!.posts).toHaveLength(2);
    for (const post of gantry!.posts) {
      expect(post.y0 - g.y).toBeLessThanOrEqual(7.5);
      expect(post.y1 - g.y).toBeGreaterThanOrEqual(7.5);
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
        // Clear of the board's two faces (0.04 either side of the road's line) by 8 cm and more.
        const h = toWorld(track, a.at.s, 0).heading;
        const off = Math.abs((q.x - road.x) * -Math.sin(h) + (q.z - road.z) * Math.cos(h));
        expect(off - 0.04).toBeGreaterThanOrEqual(0.08);
      }
    });
  });

  it('letters just the sponsor on the prime and summit strips of a plain course, at about three fifths of the big word, and keeps "presented by" on the finish', () => {
    const atlas = atlasLayout(bare);
    const bigWord = 0.62 * 1.5;
    const lines = archLines(track.course, bare);
    for (const line of lines.filter((l) => l.kind === 'prime' || l.kind === 'kom')) {
      const row = atlas.rows.find((r) => r.key === line.row)!;
      expect(row.text).not.toMatch(/PRESENTED/);
      expect(roster.sponsors).toContain(row.text);
      const arch = bareplan.signs.filter((s) => s.kind === 'arch').find((a) => a.at.s === line.at)!;
      const em = arch.quads[0]!.height * row.size;
      expect(em / bigWord).toBeGreaterThan(0.5);
      expect(em / bigWord).toBeLessThan(0.7);
    }
    const finish = lines.find((l) => l.kind === 'finish')!;
    const text = atlas.rows.find((r) => r.key === finish.row)!.text;
    expect(text).toBe('PRESENTED BY DOLCE VITA CYCLING');
  });

  it('hangs a partner strip under each of the feed zone boards, a different partner to each', () => {
    const feeds = kind('feed');
    expect(feeds).toHaveLength(2);
    expect(feeds.map((f) => f.quads[0]!.row)).toEqual(['feed0', 'feed1']);
    expect(bareplan.signs.filter((s) => s.kind === 'feed').map((f) => f.quads[0]!.row)).toEqual([
      'partner0',
      'partner1',
    ]);
    // A strip four to one in the club's look; eight to one in the plain one.
    for (const f of feeds) expect(f.quads[0]!.width / f.quads[0]!.height).toBeCloseTo(4, 6);
    for (const f of bareplan.signs.filter((s) => s.kind === 'feed'))
      expect(f.quads[0]!.width / f.quads[0]!.height).toBeCloseTo(8, 6);
  });

  it('shows the sponsors on the prime and summit strips as their tiles, in the club look', () => {
    const atlas = atlasLayout(roster);
    for (const arch of kind('arch').filter(
      (a) => a.quads[0]!.row.startsWith('by') && a.quads[0]!.row !== 'byPresenter',
    )) {
      const row = atlas.rows.find((r) => r.key === arch.quads[0]!.row)!;
      // A sponsor with a logo that reads there shows it; the others letter their names, in their own colors.
      expect(row.style).toBe(roster.logos?.[row.text] ? 'tile' : 'name');
      expect(arch.quads[0]!.height).toBeCloseTo(1.05, 6);
    }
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
    expect(vans!.quads.map((q) => q.row)).toEqual(['presenter', 'sponsorTile0', 'back']);
    expect(bareplan.signs.find((s) => s.kind === 'van')!.quads.map((q) => q.row)).toEqual([
      'presenter',
      'sponsor0',
      'back',
    ]);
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

describe('the title shot and the start of the race', () => {
  // The player rides from slot 4 of 6: the title's demo rider and the race's start picture.
  const spot = gridSpot(4, 6, track.course.start);
  const shots = [
    ['a desktop window', 1444 / 840, LANDSCAPE_RIG],
    ['a wide window', 2.2, LANDSCAPE_RIG],
    ['a phone upright', 390 / 844, PORTRAIT_RIG],
  ] as const;

  const corners = (q: Sign['quads'][number]): Vector3[] =>
    [-1, 1].flatMap((sx) =>
      [-1, 1].map(
        (sy) =>
          new Vector3(
            q.x + q.ax * q.width * 0.5 * sx,
            q.y + q.height * 0.5 * sy,
            q.z + q.az * q.width * 0.5 * sx,
          ),
      ),
    );

  it.each(shots)(
    'shows no overhead banner or strip cropped by the frame, and none nearer than 40 m, on %s',
    (_name, aspect, rig) => {
      const pose = cameraPose(track, spot.s, spot.d, rig);
      const camera = new PerspectiveCamera(pose.fov, aspect, 0.1, 3000);
      camera.position.set(pose.position.x, pose.position.y, pose.position.z);
      camera.lookAt(pose.target.x, pose.target.y, pose.target.z);
      camera.updateMatrixWorld(true);
      const inside = (v: Vector3): boolean => {
        const p = v.clone().project(camera);
        return Math.abs(p.x) <= 1 && Math.abs(p.y) <= 1 && p.z >= -1 && p.z <= 1;
      };
      for (const sign of plan.signs.filter((x) => ['gantry', 'arch'].includes(x.kind))) {
        for (const q of sign.quads) {
          // Any part in view: sample the face on a grid.
          const seen = [0, 0.25, 0.5, 0.75, 1].some((u) =>
            [0, 0.5, 1].some((v) =>
              inside(
                new Vector3(
                  q.x + q.ax * q.width * (u - 0.5),
                  q.y + q.height * (v - 0.5),
                  q.z + q.az * q.width * (u - 0.5),
                ),
              ),
            ),
          );
          if (!seen) continue;
          expect(corners(q).every(inside), `${sign.kind} at ${sign.at.s} is cropped`).toBe(true);
          if (sign.kind !== 'gantry') {
            const nearest = Math.min(...corners(q).map((c) => c.distanceTo(camera.position)));
            expect(nearest, `${sign.kind} at ${sign.at.s} is near`).toBeGreaterThanOrEqual(40);
          }
        }
      }
    },
  );
});

describe('the title picture: the side-on roadside shot across Main Street', () => {
  const windows = [
    ['a desktop window', 1444 / 840],
    ['a wide window', 2.2],
    ['a phone upright', 390 / 844],
  ] as const;

  /** The camera of the roadside shot with the bunch's middle `anchor` metres along: every spot the demo bunch can put it near the start. */
  const cameraAt = (anchor: number, aspect: number): PerspectiveCamera => {
    const pose = flybyPose(
      track,
      'roadside',
      0,
      {
        leader: { s: anchor, d: 0 },
        tail: { s: anchor, d: 0 },
        center: { s: anchor, d: 0 },
        v: 12,
      },
      { anchorS: anchor },
      aspect,
    );
    const camera = new PerspectiveCamera(pose.fov, aspect, 0.1, 3000);
    camera.position.set(pose.position.x, pose.position.y, pose.position.z);
    camera.lookAt(pose.target.x, pose.target.y, pose.target.z);
    camera.updateMatrixWorld(true);
    return camera;
  };
  // The demo bunch starts on the grid (its middle about 14 to 26 m along, riding 10 to 12 m/s) and the shot stands where it will be half way through: about 50 to 62 m.
  const anchors = [50, 53, 56, 59, 62];

  /** Points over a face, edge to edge, as they land in the frame (x, y in -1..1; z beyond 1 or below -1 is out of the view). */
  const samples = (q: Sign['quads'][number]): Vector3[] =>
    [0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875, 1].flatMap((u) =>
      [0, 0.5, 1].map(
        (v) =>
          new Vector3(
            q.x + q.ax * q.width * (u - 0.5),
            q.y + q.height * (v - 0.5),
            q.z + q.az * q.width * (u - 0.5),
          ),
      ),
    );
  const inFrame = (camera: PerspectiveCamera, v: Vector3): boolean => {
    const p = v.clone().project(camera);
    return Math.abs(p.x) <= 1 && Math.abs(p.y) <= 1 && p.z >= -1 && p.z <= 1;
  };

  it.each(windows)('shows no part of the gantry board in the frame, on %s', (_n, aspect) => {
    for (const anchor of anchors) {
      const camera = cameraAt(anchor, aspect);
      for (const sign of kind('gantry'))
        for (const q of sign.quads)
          expect(
            samples(q).some((v) => inFrame(camera, v)),
            `the gantry board shows with the bunch at ${anchor}`,
          ).toBe(false);
    }
  });

  it.each(windows)('shows every barrier board whole or not at all, on %s', (_n, aspect) => {
    for (const anchor of anchors) {
      const camera = cameraAt(anchor, aspect);
      for (const sign of kind('barrier'))
        for (const q of sign.quads) {
          const pts = samples(q);
          const seen = pts.filter((v) => inFrame(camera, v)).length;
          expect(
            seen === 0 || seen === pts.length,
            `the barrier board at ${sign.at.s.toFixed(0)} is cropped with the bunch at ${anchor}`,
          ).toBe(true);
        }
    }
  });
});

describe('every name on the lap', () => {
  it('lettered or pictured: the presenter, all three sponsors and all eight partners stand on some board', () => {
    const layout = atlasLayout(roster);
    const seen = new Set(
      plan.signs.flatMap((s) => s.quads.map((q) => layout.rows.find((r) => r.key === q.row)!.text)),
    );
    for (const name of [...roster.sponsors, ...roster.partners])
      expect(seen.has(name), name).toBe(true);
    expect([...seen].some((t) => t.includes(roster.presenter.toUpperCase()))).toBe(true);
  });
});

describe('what a board shows, judged from 25 m', () => {
  const layout = atlasLayout(roster);
  const rowOfQuad = (q: Sign['quads'][number]) => layout.rows.find((r) => r.key === q.row)!;
  /** The drawn height of a logo on a quad, in screen pixels at the judging distance, and the share of the face's width the logos cover. */
  const logoOn = (q: Sign['quads'][number]) => {
    const row = rowOfQuad(q);
    const scale = q.height / row.height;
    const [shape, fill] = COURSE_LOGOS[row.logo!]!;
    if (row.beside) {
      // Once, whole at the board's height; the sponsor's name fills the rest of the face.
      const { tile } = besideIn({ width: row.width, height: row.height }, row.aspect!);
      return { px: tile.height * scale * fill * PX_PER_M, coverage: 1 };
    }
    const tiles = tilesIn({ width: row.width, height: row.height }, row.aspect!);
    const height = tiles.height * scale * fill;
    const width = Math.min(height * shape, tiles.width * scale);
    return { px: height * PX_PER_M, coverage: (tiles.count * width) / q.width };
  };

  it('draws every logo on the lap at least 14 px tall from 25 m, and across at least 40% of its board', () => {
    let seen = 0;
    for (const sign of plan.signs)
      for (const q of sign.quads) {
        if (rowOfQuad(q).style !== 'tile') continue;
        const { px, coverage } = logoOn(q);
        expect(px, `${sign.kind} ${q.row}`).toBeGreaterThanOrEqual(14 - 0.05);
        expect(coverage, `${sign.kind} ${q.row}`).toBeGreaterThanOrEqual(0.4);
        seen++;
      }
    expect(seen).toBeGreaterThan(10);
  });

  it('letters a name in its sponsor colors, ink 4.5 to 1 on the ground, wherever its logo would not read', () => {
    const lum = (c: number): number => {
      const lin = (v: number): number =>
        v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4;
      return 0.2126 * lin((c >> 16) & 255) + 0.7152 * lin((c >> 8) & 255) + 0.0722 * lin(c & 255);
    };
    for (const name of [...roster.sponsors, ...roster.partners]) {
      const { bg, fg } = sponsorColors(roster, name);
      const [hi, lo] = [Math.max(lum(bg), lum(fg)), Math.min(lum(bg), lum(fg))];
      expect((hi + 0.05) / (lo + 0.05), name).toBeGreaterThanOrEqual(4.5);
    }
    for (const sign of plan.signs)
      for (const q of sign.quads) {
        const row = rowOfQuad(q);
        if (row.style !== 'name') continue;
        const own = sponsorColors(roster, row.text);
        expect([row.bg, row.fg]).toEqual([own.bg, own.fg]);
      }
  });

  it('keeps the plain look lettered, with no tile on any face', () => {
    const plainLayout = atlasLayout(bare);
    for (const sign of bareplan.signs)
      for (const q of sign.quads)
        expect(plainLayout.rows.find((r) => r.key === q.row)!.style).toBeUndefined();
  });
});

describe('a roster with few names', () => {
  const few: readonly [string, Roster][] = [
    ['no sponsors and no partners', { presenter: roster.presenter, sponsors: [], partners: [] }],
    ['no partners', { presenter: roster.presenter, sponsors: roster.sponsors, partners: [] }],
    ['no sponsors', { presenter: roster.presenter, sponsors: [], partners: roster.partners }],
    [
      'one sponsor and one partner',
      { presenter: roster.presenter, sponsors: ['One'], partners: ['Two'] },
    ],
    ['the club look and no names', { ...roster, sponsors: [], partners: [] }],
    [
      'the club look and one of each',
      { ...roster, sponsors: roster.sponsors.slice(0, 1), partners: roster.partners.slice(0, 1) },
    ],
  ];

  it.each(few)('asks for no row the atlas does not have: %s', (_name, small) => {
    const sparse = planSigns({ ...input, roster: small });
    const layout = atlasLayout(small);
    expect(() => signGeometry(sparse.signs, layout)).not.toThrow();
    for (const sign of sparse.signs)
      for (const q of sign.quads)
        expect(
          layout.rows.some((r) => r.key === q.row),
          q.row,
        ).toBe(true);
  });
});

describe("a roster that is only a club's name (Berkeley's race)", () => {
  const club = rosterFor('berkeley')!;
  const berkeley = withRunOut(loadTrack('berkeley'));
  const bfield = createTerrainField(berkeley);
  const bworld = planWorld(berkeley, bfield, 1.5);
  const binput = {
    track: berkeley,
    roster: club,
    placements: bworld.roadside.placements,
    strips: bworld.roadside.strips,
    footprints: bworld.roadside.footprints,
    roadGaps: bworld.roadside.roadGaps,
    trees: bworld.treeLists.flat(),
    groundAt: (x: number, z: number) => surfaceAt(bfield, x, z) - 0.05,
  };
  const bplan = planSigns(binput);
  const layout = atlasLayout(club);
  const credit = new Set(['presenter', 'gantry', 'byPresenter', 'back', 'post']);

  it('has an atlas of the club name and the two swatches, and no row for a sponsor or partner', () => {
    expect(layout.rows.every((r) => credit.has(r.key))).toBe(true);
    expect(layout.rows.filter((r) => r.text !== '').map((r) => r.text)).toEqual(
      expect.arrayContaining(['BERKELEY BICYCLE CLUB']),
    );
    for (const r of layout.rows) {
      expect(r.text).not.toMatch(/undefined|NaN/);
      expect([r.x, r.y, r.width, r.height].every(Number.isFinite)).toBe(true);
    }
  });

  it('letters only the club on every face, and fills no sponsor or partner place', () => {
    expect(bplan.signs.length).toBeGreaterThan(0);
    for (const sign of bplan.signs)
      for (const q of sign.quads) {
        expect(credit.has(q.row), q.row).toBe(true);
        expect([q.x, q.y, q.z, q.width, q.height].every(Number.isFinite)).toBe(true);
      }
  });

  it('hangs no strip under a prime, the summit or the kite, and one under the finish', () => {
    const lines = archLines(berkeley.course, club);
    expect(lines.map((l) => l.row)).toEqual(lines.map(() => 'byPresenter'));
    expect(lines.map((l) => l.kind)).toEqual(pieces(berkeley.course, 'finish').map(() => 'finish'));
    expect(surpriseLine(club, 40)).toBeNull();
  });

  it('has no feed-zone strips and no roadside boards', () => {
    expect(bplan.signs.filter((s) => s.kind === 'feed' || s.kind === 'roadside')).toEqual([]);
  });

  it('builds geometry from the plan without a missing row', () => {
    expect(() => signGeometry(bplan.signs, layout)).not.toThrow();
  });
});
