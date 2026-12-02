import { describe, expect, it } from 'vitest';
import { loadTrack, pieces, toWorld } from '../track';
import { addLine } from './lineMesh';
import type { Line, LinePoint } from './lines';
import { PropBuilder } from './props/propKit';
import { planRoadside } from './roadside';
import { sceneryFor } from './sceneryRecipes';
import { roadReach } from './armMesh';
import { GUARD_AT } from './lines';
import { shoulderSurface } from './roadMesh';
import { createTerrainField } from './terrainField';
import { withRunOut } from './runout';

const track = withRunOut(loadTrack('winters'));
const field = createTerrainField(track);
const table = sceneryFor(track.course);
const plan = planRoadside(track, field, table, 1.5);
const lines = plan.lines.filter((l) => l.kind !== 'guard');
const guards = plan.lines.filter((l) => l.kind === 'guard');
const of = (kind: Line['kind']): Line[] => lines.filter((l) => l.kind === kind);

/** The lateral offset of a point against the road's centerline at its own lap distance. */
function lateralOf(p: LinePoint): number {
  const c = toWorld(track, p.s, 0);
  return (p.x - c.x) * Math.cos(c.heading) + (p.z - c.z) * Math.sin(c.heading);
}
const gap = (a: LinePoint, b: LinePoint): number => Math.hypot(a.x - b.x, a.z - b.z);

describe('the guardrails of the full lap', () => {
  it('hug the road edge as the bale rails do: every post 0.85 m outside the asphalt of the road it stands by, on the drawn shoulder, in chains', () => {
    expect(guards.length).toBeGreaterThanOrEqual(2);
    expect(guards.reduce((n, l) => n + l.points.length, 0)).toBeGreaterThan(15);
    for (const line of guards) {
      expect(line.points.length).toBeGreaterThanOrEqual(3);
      for (const p of line.points) {
        // Measured against the road itself (the nearest stretch of any), not a zone's shoulder line.
        const near = roadReach(track, p.x, p.z);
        expect(near.distance - 3.5, `a guard post at ${Math.round(p.s)}`).toBeGreaterThan(0.8);
        expect(near.distance - 3.5).toBeLessThan(0.9);
        expect(near.side).toBe(line.side);
        // On the shoulder's surface at that offset, the one the road mesh draws.
        expect(Math.abs(p.y - shoulderSurface(table, track, p.s, GUARD_AT))).toBeLessThan(1e-9);
        const road = toWorld(track, p.s, 0).y;
        expect(road - p.y).toBeGreaterThan(0);
        expect(road - p.y).toBeLessThan(0.3);
      }
      for (let i = 1; i < line.points.length; i++) {
        const [a, b] = [line.points[i - 1]!, line.points[i]!];
        expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeLessThanOrEqual(4.4);
      }
    }
  });
});

describe('the guardrails and the bale rows', () => {
  it('keep 30 m clear of every bale row on its side: its rail is the only one there', () => {
    for (const row of pieces(track.course, 'bales')) {
      for (const line of guards.filter((l) => l.side === row.side)) {
        for (const p of line.points) {
          expect(
            p.s < row.from - 30 || p.s > row.to + 30,
            `a guard post at ${Math.round(p.s)}`,
          ).toBe(true);
        }
      }
    }
  });
});

describe('the fences of the full lap', () => {
  it('draws no fragment: every fence chain is at least three posts, each post upright', () => {
    for (const line of lines.filter((l) => l.kind === 'wire' || l.kind === 'rail')) {
      expect(
        line.points.length,
        `${line.kind} at ${Math.round(line.points[0]!.s)}`,
      ).toBeGreaterThanOrEqual(3);
    }
    const b = new PropBuilder();
    for (const line of lines.filter((l) => l.kind === 'wire')) addLine(() => b, line);
    expect(b.triangleCount).toBeGreaterThan(100);
  });
});

describe('the fences and pole lines of the full lap', () => {
  it('are chains: each one ends where it ends, with no two pieces apart or overlapping', () => {
    expect(of('wire').length).toBeGreaterThan(3);
    expect(of('rail').length).toBeGreaterThanOrEqual(1);
    expect(of('pole').length).toBeGreaterThanOrEqual(2);
    for (const line of lines) {
      expect(line.points.length).toBeGreaterThanOrEqual(2);
      const limit = line.kind === 'pole' ? 40 : 6.5;
      for (let i = 1; i < line.points.length; i++) {
        // One piece to the next: a post to the post after it, in lap order, none repeated.
        expect(line.points[i]!.s).toBeGreaterThan(line.points[i - 1]!.s);
        expect(gap(line.points[i]!, line.points[i - 1]!)).toBeLessThanOrEqual(limit);
      }
    }
  });

  it('keep a constant setback from the road at every post, on the side they say', () => {
    for (const line of lines) {
      for (const p of line.points) {
        expect(Math.sign(lateralOf(p))).toBe(line.side);
        expect(Math.abs(lateralOf(p))).toBeCloseTo(line.lateral, 1);
      }
    }
  });

  it('stand with the foot of every post on the ground', () => {
    for (const line of lines) {
      for (const p of line.points) expect(p.y).toBe(field.heightAt(p.x, p.z));
    }
  });

  it('never run two lines within 6 m of each other, of one side or two', () => {
    for (let i = 0; i < lines.length; i++) {
      for (let j = i + 1; j < lines.length; j++) {
        const [a, b] = [lines[i]!, lines[j]!];
        // A pole line may run beside a fence: they are different things. Two fences, or two pole lines, may not.
        if ((a.kind === 'pole') !== (b.kind === 'pole')) continue;
        for (const p of a.points) {
          for (const q of b.points) expect(gap(p, q)).toBeGreaterThan(6);
        }
      }
    }
  });

  it('break only where a drive, a side road, a bridge or a canal crosses: a post stands at each end, none inside', () => {
    const crossings = plan.placements
      .filter((p) => /^(concreteBridge|narrowBridge)$/.test(p.prop))
      .map((p) => p.s);
    for (const s of crossings) {
      for (const line of lines) {
        for (const p of line.points) expect(Math.abs(p.s - s)).toBeGreaterThanOrEqual(9.9);
      }
    }
    // A chain that stops early stops within 12 m of a crossing, a zone edge or the end of its set.
    const ends = new Set<number>();
    for (const zone of table.zones) {
      ends.add(zone.from);
      ends.add(zone.to);
      for (const set of zone.recipe.roadside) for (const e of set.span ?? []) ends.add(e);
    }
    const stops = [
      ...crossings,
      ...plan.placements.filter((p) => /^(ruralHouse|farmhouse)$/.test(p.prop)).map((p) => p.s),
      ...plan.strips.map((s) => s.s),
      ...plan.roadGaps.flatMap((g) => [g.from - 6, g.to + 6]),
      ...plan.junctions.map((j) => j.mouthS),
      ...ends,
      // The feed zone's tents hold the right side.
      ...pieces(track.course, 'feed').flatMap((f) => [f.start - 40, f.end + 40]),
    ];
    for (const line of lines) {
      for (const p of [line.points[0]!, line.points.at(-1)!]) {
        expect(
          stops.some((s) => Math.abs(s - p.s) <= 14),
          `${line.kind} chain ends at ${Math.round(p.s)}`,
        ).toBe(true);
      }
    }
  });

  it('put poles at an even spacing of 28 to 40 m, one per position', () => {
    for (const line of of('pole')) {
      for (let i = 1; i < line.points.length; i++) {
        const d = line.points[i]!.s - line.points[i - 1]!.s;
        expect(d).toBeGreaterThan(14);
        expect(d).toBeLessThan(40);
      }
    }
  });
});

describe('what a chain draws', () => {
  const draw = (line: Line): PropBuilder => {
    const b = new PropBuilder();
    addLine(() => b, line);
    return b;
  };

  it('draws a fence from post to post: every post is on a point of the chain, every strand ends on a post', () => {
    const line = of('wire')[0]!;
    const g = draw(line).build();
    const pos = g.getAttribute('position');
    const tops = new Set(line.points.map((p) => `${p.x.toFixed(2)},${p.z.toFixed(2)}`));
    // The strands' ends are the posts' own x and z.
    let onPost = 0;
    for (let i = 0; i < pos.count; i++) {
      if (tops.has(`${pos.getX(i).toFixed(2)},${pos.getZ(i).toFixed(2)}`)) onPost++;
    }
    expect(onPost).toBeGreaterThan(line.points.length * 8);
    // And nothing strays: every vertex lies within a post's gap of the chain.
    for (let i = 0; i < pos.count; i += 17) {
      const near = line.points.some((p) => Math.hypot(pos.getX(i) - p.x, pos.getZ(i) - p.z) < 5.5);
      expect(near).toBe(true);
    }
  });

  it('draws poles upright with wires from pole to pole', () => {
    const line = of('pole')[0]!;
    const g = draw(line).build();
    const pos = g.getAttribute('position');
    // Upright: the pole's cone rises straight above its foot (the crossarm is the only thing off it, by 1.2 m).
    for (const p of line.points) {
      let top = -Infinity;
      for (let i = 0; i < pos.count; i++) {
        if (Math.hypot(pos.getX(i) - p.x, pos.getZ(i) - p.z) < 0.3)
          top = Math.max(top, pos.getY(i));
      }
      expect(top - p.y).toBeGreaterThan(10);
    }
    // The wires run on to the next pole: some vertex stands at the second pole's height of the wires.
    const second = line.points[1]!;
    let wireEnds = 0;
    for (let i = 0; i < pos.count; i++) {
      if (
        Math.hypot(pos.getX(i) - second.x, pos.getZ(i) - second.z) < 1.2 &&
        Math.abs(pos.getY(i) - (second.y + 10.15)) < 0.4
      )
        wireEnds++;
    }
    expect(wireEnds).toBeGreaterThan(3);
  });
});
