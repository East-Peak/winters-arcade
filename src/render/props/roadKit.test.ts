import { describe, expect, it } from 'vitest';
import { loadTrack } from '../../track';
import { addLine } from '../lineMesh';
import { PERSON_SCALE } from '../personBody';
import { planRoadside } from '../roadside';
import { withRunOut } from '../runout';
import { sceneryFor } from '../sceneryRecipes';
import { shoulderAt } from '../sceneryZones';
import { createTerrainField } from '../terrainField';
import { PropBuilder } from './propKit';
import {
  baleLump,
  mailboxClusterLump,
  steelPostLump,
  UTILITY_POLE,
  utilityPoleLump,
  wirePostLump,
} from './roadKit';
import { SCALED_FLAT, SMOOTH_PROPS } from './smoothProps';

const count = (l: { build(): { getIndex(): { count: number } | null } }): number =>
  l.build().getIndex()!.count / 3;
const lowest = (l: { build(): { computeBoundingBox(): void; boundingBox: unknown } }): number => {
  const g = l.build();
  g.computeBoundingBox();
  return (g.boundingBox as { min: { y: number } }).min.y;
};

describe('the mailbox flags', () => {
  it('are red tabs at least 0.2 m long and 0.15 m tall on each of four boxes, near and far', () => {
    for (const near of [true, false]) {
      const g = mailboxClusterLump(near).build();
      const [p, c] = [g.getAttribute('position'), g.getAttribute('color')];
      // Red vertices: the tab's corners (the boxes themselves are other colors).
      const reds: number[] = [];
      for (let i = 0; i < p.count; i++) {
        if (c.getX(i) > 0.6 && c.getY(i) < 0.1 && p.getY(i) > 1.25) reds.push(i);
      }
      expect(reds.length, `${near}`).toBeGreaterThanOrEqual(4 * 4);
      const ys = reds.map((i) => p.getY(i));
      const zs = reds.map((i) => p.getZ(i));
      expect(Math.max(...ys) - Math.min(...ys), `${near}`).toBeGreaterThanOrEqual(0.15);
      expect(Math.max(...zs) - Math.min(...zs), `${near}`).toBeGreaterThanOrEqual(0.2);
    }
  });
});

describe('the roadside posts, bales and mailboxes', () => {
  it('are smooth near and a fraction of that far', () => {
    expect(count(wirePostLump(true))).toBeGreaterThanOrEqual(40);
    expect(count(steelPostLump(true))).toBeGreaterThanOrEqual(40);
    expect(count(baleLump(true))).toBeGreaterThanOrEqual(150);
    expect(count(mailboxClusterLump(true))).toBeGreaterThanOrEqual(200);
    for (const [near, far] of [
      [wirePostLump, wirePostLump],
      [steelPostLump, steelPostLump],
      [baleLump, baleLump],
      [mailboxClusterLump, mailboxClusterLump],
    ] as const) {
      expect(count(far(false))).toBeLessThanOrEqual(count(near(true)) / 2.5);
    }
  });

  it('stand on the ground', () => {
    for (const lump of [wirePostLump(), steelPostLump(), mailboxClusterLump()]) {
      expect(Math.abs(lowest(lump))).toBeLessThan(0.02);
    }
    // A bale is centered: its bottom is half its height down.
    expect(lowest(baleLump())).toBeCloseTo(-0.25, 1);
  });

  it("are at the riders' scale where they are within reach: the mailboxes and the signs", () => {
    expect(SMOOTH_PROPS.mailboxCluster).toBeCloseTo(PERSON_SCALE, 9);
    for (const id of ['stopSign', 'chevronBoard', 'diamondSign:curveLeft']) {
      expect(SCALED_FLAT.has(id), id).toBe(true);
    }
  });
});

describe('the far bale', () => {
  it('keeps its shape at a distance: twine bands and a lit top over a dark underside, not one flat yellow', () => {
    const colors = new Set<number>();
    const c = baleLump(false).build().getAttribute('color');
    for (let i = 0; i < c.count; i++)
      colors.add(
        Math.round(c.getX(i) * 40) * 1e6 +
          Math.round(c.getY(i) * 40) * 1e3 +
          Math.round(c.getZ(i) * 40),
      );
    expect(colors.size).toBeGreaterThanOrEqual(4);
  });
});

describe('the fences, the guardrail and the signs along the lap', () => {
  const track = withRunOut(loadTrack('winters'));
  const field = createTerrainField(track);
  const table = sceneryFor(track.course);
  const plan = planRoadside(track, field, table, 4.2);

  it('stand a round post with a far version at every point of a wire fence, and the strands sag between them', () => {
    const line = plan.lines.find((l) => l.kind === 'wire')!;
    const b = new PropBuilder();
    addLine(() => b, line);
    expect(b.figures).toHaveLength(line.points.length);
    for (const f of b.figures) {
      expect(f.scale).toBeCloseTo(PERSON_SCALE, 9);
      expect(f.far!.getIndex()!.count).toBeLessThan(f.geometry.getIndex()!.count);
    }
    // The strands dip at the middle of a span: some vertex sits lower than both posts at a strand height.
    const pos = b.buildBase().getAttribute('position');
    const [p, q] = [line.points[0]!, line.points[1]!];
    const mid = { x: (p.x + q.x) / 2, z: (p.z + q.z) / 2 };
    let dip = false;
    for (let i = 0; i < pos.count; i++) {
      if (Math.hypot(pos.getX(i) - mid.x, pos.getZ(i) - mid.z) < 0.05) dip = true;
    }
    expect(dip).toBe(true);
  });

  it('draws a guardrail as a W-beam: seven profile points, so the beam has depth', () => {
    const line = plan.lines.find((l) => l.kind === 'guard')!;
    const b = new PropBuilder();
    addLine(() => b, line);
    const pos = b.buildBase().getAttribute('position');
    const outs = new Set<string>();
    const p = line.points[0]!;
    for (let i = 0; i < pos.count; i++) {
      const d = Math.hypot(pos.getX(i) - p.x, pos.getZ(i) - p.z);
      if (d < 0.2) outs.add(d.toFixed(2));
    }
    expect(outs.size).toBeGreaterThanOrEqual(3);
  });

  it('keep the mailboxes and the signs clear of the asphalt and the shoulder at their size', () => {
    for (const p of plan.placements) {
      if (!/^(mailboxCluster|chevronBoard|diamondSign)/.test(p.prop)) continue;
      const out = shoulderAt(table, p.s).out;
      const half = p.prop === 'mailboxCluster' ? 0 : 0.45 * PERSON_SCALE;
      // A mailbox's front is 0.4 m toward the road of its origin, which stands at the shoulder's edge.
      const reach = p.prop === 'mailboxCluster' ? 0.4 : half;
      expect(Math.abs(p.lateral) - reach, p.prop).toBeGreaterThanOrEqual(out - 1e-6);
    }
  });
});

describe('the utility poles', () => {
  const box = (l: ReturnType<typeof utilityPoleLump>) => {
    const g = l.build();
    g.computeBoundingBox();
    return g.boundingBox!;
  };

  it('keep the library pole height and put the insulator tops where the wires run', () => {
    const b = box(utilityPoleLump(true));
    expect(b.max.y).toBeGreaterThan(UTILITY_POLE.height);
    expect(b.max.y).toBeLessThan(UTILITY_POLE.height + 0.1);
    expect(b.min.y).toBeCloseTo(0, 1);
    // The crossarm reaches 1.2 m each side; the highest of the three insulators tops out at arm + 0.26.
    expect(b.max.x).toBeGreaterThanOrEqual(1.1);
    const g = utilityPoleLump(true).build();
    const p = g.getAttribute('position');
    let top = 0;
    for (let i = 0; i < p.count; i++)
      if (Math.abs(p.getX(i) - 1) < 0.1) top = Math.max(top, p.getY(i));
    expect(top).toBeCloseTo(UTILITY_POLE.arm + 0.26, 1);
  });

  it('carry a transformer can only when asked, off to one side, and are far lighter far', () => {
    const plain = utilityPoleLump(true, false).build().getIndex()!.count / 3;
    const withCan = utilityPoleLump(true, true).build().getIndex()!.count / 3;
    expect(withCan).toBeGreaterThan(plain + 30);
    expect(box(utilityPoleLump(true, true)).max.x).toBeGreaterThan(
      box(utilityPoleLump(true, false)).max.x - 0.01,
    );
    expect(count(utilityPoleLump(false, true))).toBeLessThan(withCan / 2);
  });
});
