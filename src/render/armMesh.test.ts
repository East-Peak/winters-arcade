import { DEAD_END_LENGTH } from './junction';
import { Color } from 'three';
import { describe, expect, it } from 'vitest';
import { loadTrack } from '../track';
import { toWorld } from '../track/query';
import { addArm, ASPHALT_EDGE, earClip, EASE, planMouth, roadReach, type Arm } from './armMesh';
import { PALETTE } from './palette';
import { PropBuilder } from './props/propKit';
import { buildRoad } from './roadMesh';
import { planRoadside } from './roadside';
import { sceneryFor } from './sceneryRecipes';
import { addStrip } from './strips';
import { createTerrainField } from './terrainField';
import { surfaceAt } from './terrainMesh';
import { withRunOut } from './runout';
import { MeshBuilder } from './meshBuilder';

const track = withRunOut(loadTrack('winters'));
const field = createTerrainField(track);
const table = sceneryFor(track.course);
const plan = planRoadside(track, field, table, 1.5);
const deg = (r: number): number => (r * 180) / Math.PI;

/** Every vertex an arm draws. */
function verticesOf(arm: Arm): { x: number; y: number; z: number }[] {
  const b = new PropBuilder();
  addArm(() => b, field, track, arm);
  const pos = b.build().getAttribute('position');
  return Array.from({ length: pos.count }, (_, i) => ({
    x: pos.getX(i),
    y: pos.getY(i),
    z: pos.getZ(i),
  }));
}

const arms: { name: string; arm: Arm }[] = [
  ...plan.junctions.map((j) => ({ name: `side road at ${Math.round(j.mouthS)}`, arm: j.road })),
  { name: 'the cross road', arm: plan.highway!.crossRoad },
  ...plan.deadEnds.map((d) => ({ name: 'the dead end', arm: d.road })),
];

describe('the side roads at the two T junctions', () => {
  it('has two, 6 m wide, leaving square to the race road to within 2 degrees, on the outside of the bend', () => {
    expect(plan.junctions).toHaveLength(2);
    for (const j of plan.junctions) {
      expect(j.road.width).toBe(6);
      const near = roadReach(track, j.road.ax, j.road.az);
      const road = toWorld(track, near.s, 0);
      // The road's right is (cos h, sin h); the arm's axis is square to the road when it lies along it.
      const along = Math.abs(
        j.road.dx * Math.cos(road.heading) + j.road.dz * Math.sin(road.heading),
      );
      expect(deg(Math.acos(Math.min(1, along)))).toBeLessThan(2);
      // On the side the sign of the lateral says.
      expect(
        Math.sign(j.road.dx * Math.cos(road.heading) + j.road.dz * Math.sin(road.heading)),
      ).toBe(j.side);
    }
  });

  it("starts at the race road's asphalt edge: a side road's corners and every arm's axis 3.5 m from the centerline", () => {
    for (const { name, arm } of arms) {
      const m = planMouth(track, arm);
      const axis = roadReach(track, arm.ax + arm.dx * m.axisExit, arm.az + arm.dz * m.axisExit);
      expect(Math.abs(axis.distance - ASPHALT_EDGE), name).toBeLessThan(0.05);
    }
    for (const j of plan.junctions) {
      for (const c of j.mouth.corners) {
        expect(Math.abs(roadReach(track, c[0], c[2]).distance - ASPHALT_EDGE)).toBeLessThan(0.05);
      }
    }
  });

  it("draws nothing on the race road's asphalt beyond a hand's width: every vertex of every arm is outside its edge, or within 0.35 m of it (the mouth overlaps the edge so no shoulder shows between)", () => {
    for (const { name, arm } of arms) {
      for (const v of verticesOf(arm)) {
        expect(
          roadReach(track, v.x, v.z).distance,
          `${name} at ${Math.round(v.x)}, ${Math.round(v.z)}`,
        ).toBeGreaterThan(ASPHALT_EDGE - 0.35);
      }
    }
  });

  it('keeps every gravel strip, drive, apron and track outside the asphalt of every stretch of road', () => {
    for (const strip of plan.strips) {
      const b = new MeshBuilder();
      addStrip(b, field, track, strip);
      const pos = b.build().getAttribute('position');
      for (let i = 0; i < pos.count; i++) {
        const d = roadReach(track, pos.getX(i), pos.getZ(i)).distance;
        expect(d, `a strip at ${Math.round(strip.s)} from ${strip.from}`).toBeGreaterThan(
          ASPHALT_EDGE - 0.1,
        );
      }
    }
  });

  it('stands the stop sign on the right-hand side as one leaves, 2 to 3.5 m back from the mouth, facing along the road', () => {
    for (const j of plan.junctions) {
      const m = j.mouth;
      const [sx, sz] = [j.sign.x - j.road.ax, j.sign.z - j.road.az];
      const back = sx * m.n[0] + sz * m.n[1] - m.start;
      expect(back).toBeGreaterThan(2);
      expect(back).toBeLessThan(3.5);
      // The right-hand side seen leaving the road toward the race road is -r.
      const side = -(sx * m.r[0] + sz * m.r[1]);
      expect(side).toBeGreaterThan(3.2);
      expect(side).toBeLessThan(6);
      expect(Math.sin(j.sign.yaw) * j.road.dx + Math.cos(j.sign.yaw) * j.road.dz).toBeGreaterThan(
        0.999,
      );
    }
  });

  it("breaks the race road's edge line across each mouth, and nothing else", () => {
    const windows: never[] = [];
    const whole = buildRoad(track, windows);
    const cut = buildRoad(track, windows, plan.roadGaps);
    const count = (g: ReturnType<typeof buildRoad>): number =>
      g.children.reduce(
        (n, c) =>
          n +
          ((
            c as { geometry?: { getAttribute(a: string): { count: number } } }
          ).geometry?.getAttribute('position').count ?? 0),
        0,
      );
    expect(plan.roadGaps).toHaveLength(4);
    expect(count(cut)).toBeLessThan(count(whole));
    // Each gap is a stretch of one side: a dozen metres for a side road, longer where the cross road meets the bend slantwise.
    for (const g of plan.roadGaps) {
      expect(g.to - g.from).toBeGreaterThan(8);
      expect(g.to - g.from).toBeLessThan(60);
    }
  });
});

describe('the cross road under the overpass', () => {
  const arm = plan.highway!.crossRoad;
  it('runs along the road the race rides after the turn, to within 2 degrees (it is that road carried back)', () => {
    // The race's heading after the turn: from the sample 60 m on from the corner, where it is steady.
    const corner = roadReach(track, arm.ax, arm.az).s;
    const after = toWorld(track, corner + 70, 0).heading;
    const forward = { x: Math.sin(after), z: -Math.cos(after) };
    // The arm points away from the race road: back along that heading.
    const dot = -(arm.dx * forward.x + arm.dz * forward.z);
    expect(deg(Math.acos(Math.min(1, dot)))).toBeLessThan(2);
  });

  it("is 7 m wide with the race road's own lines, and meets the race road's outer asphalt edge at the same height, to 0.1 m", () => {
    expect(arm.width).toBe(7);
    expect(arm.style).toBe('road');
    const m = planMouth(track, arm);
    // Its axis leaves the asphalt at the edge, and at least one of its corners is on the edge.
    const axis = roadReach(track, arm.ax + arm.dx * m.axisExit, arm.az + arm.dz * m.axisExit);
    expect(Math.abs(axis.distance - ASPHALT_EDGE)).toBeLessThan(0.05);
    expect(
      Math.min(
        ...m.corners.map((c) => Math.abs(roadReach(track, c[0], c[2]).distance - ASPHALT_EDGE)),
      ),
    ).toBeLessThan(0.05);
    // Every vertex of it at the edge sits at the race road's own level.
    let near = 0;
    for (const v of verticesOf(arm)) {
      const reach = roadReach(track, v.x, v.z);
      if (reach.distance > ASPHALT_EDGE + 0.2) continue;
      near++;
      expect(Math.abs(v.y - toWorld(track, reach.s, 0).y)).toBeLessThan(0.1);
    }
    expect(near).toBeGreaterThan(3);
  });

  it("leaves its asphalt with the race road's colors: asphalt, white edge lines, double yellow", () => {
    const b = new PropBuilder();
    addArm(() => b, field, track, arm);
    const colors = b.build().getAttribute('color');
    const count = (hex: number): number => {
      const c = new Color(hex);
      let n = 0;
      for (let i = 0; i < colors.count; i++) {
        if (
          Math.abs(colors.getX(i) - c.r) < 0.01 &&
          Math.abs(colors.getY(i) - c.g) < 0.01 &&
          Math.abs(colors.getZ(i) - c.b) < 0.01
        )
          n++;
      }
      return n;
    };
    expect(count(PALETTE.yellowLine)).toBeGreaterThan(20);
    expect(count(PALETTE.edgeLine)).toBeGreaterThan(20);
    expect(count(PALETTE.asphalt)).toBeGreaterThan(40);
  });
});

describe('where the cross road joins', () => {
  const arm = plan.highway!.crossRoad;
  it('meets the race road at its level and comes down to the ground over 40 m, with no step', () => {
    const m = planMouth(track, arm);
    const t = (v: { x: number; z: number }): number =>
      (v.x - arm.ax) * arm.dx + (v.z - arm.az) * arm.dz - m.start;
    const vertices = verticesOf(arm);
    const atMouth = vertices.filter((v) => t(v) > -0.5 && t(v) < 1.5);
    expect(atMouth.length).toBeGreaterThan(4);
    for (const v of atMouth) expect(Math.abs(v.y - m.level)).toBeLessThan(0.15);
    // 40 m out it is on the ground as drawn (the asphalt a hand above it).
    const far = vertices.filter((v) => t(v) > 41 && t(v) < 60);
    expect(far.length).toBeGreaterThan(10);
    for (const v of far) expect(Math.abs(v.y - surfaceAt(field, v.x, v.z))).toBeLessThan(0.12);
    // Between, it only ever goes down with distance (to a hand): no raised wedge. Past the 40 m it is
    // the ground's own slope, which climbs gently here with the road it runs beside.
    const centre = vertices.filter(
      (v) =>
        Math.abs((v.x - arm.ax) * -arm.dz + (v.z - arm.az) * arm.dx) < 0.3 && t(v) > 0 && t(v) < 40,
    );
    expect(centre.length).toBeGreaterThan(2);
    const byT = centre.sort((a, b) => t(a) - t(b));
    for (let i = 1; i < byT.length; i++) expect(byT[i]!.y - byT[i - 1]!.y).toBeLessThan(0.1);
  });
});

describe('the fences and the junctions', () => {
  it("stop short of every arm: no fence post stands within the arm's width and its mouth", () => {
    for (const { name, arm } of arms) {
      const w = (arm.width ?? 7) / 2 + 1.5;
      for (const line of plan.lines.filter((l) => l.kind === 'wire' || l.kind === 'rail')) {
        for (const p of line.points) {
          const [qx, qz] = [p.x - arm.ax, p.z - arm.az];
          const t = qx * arm.dx + qz * arm.dz;
          const u = Math.abs(-qx * arm.dz + qz * arm.dx);
          if (t > 0 && t < 40)
            expect(u, `${name}: a ${line.kind} post at ${Math.round(p.s)}`).toBeGreaterThan(w);
        }
      }
    }
  });
});

describe('every arm lies on the ground it leaves from', () => {
  it('no vertex of a side road or the cross road is more than 0.15 m off the drawn ground once eased down, or below it before', () => {
    for (const { name, arm } of arms) {
      const mouth = planMouth(track, arm);
      for (const v of verticesOf(arm)) {
        const t = (v.x - arm.ax) * arm.dx + (v.z - arm.az) * arm.dz;
        const off = v.y - surfaceAt(field, v.x, v.z);
        if (t - mouth.start > EASE) expect(Math.abs(off), name).toBeLessThanOrEqual(0.15);
        else expect(off, name).toBeGreaterThan(-0.15);
      }
    }
  });
});

describe('the dead end at the 1060 bend: a proper T, closed by a barrier', () => {
  it('leaves square to the race road for the 26 m stub past where it clears it, with a barrier as wide as the road across its end', () => {
    expect(plan.deadEnds).toHaveLength(1);
    const end = plan.deadEnds[0]!;
    const mouth = planMouth(track, end.road);
    const length = Math.hypot(end.road.bx - end.road.ax, end.road.bz - end.road.az);
    expect(length - mouth.start).toBeCloseTo(DEAD_END_LENGTH, 6);
    // It leaves the road square, like the side roads: across the road's own direction where it begins.
    const road = toWorld(track, roadReach(track, end.road.ax, end.road.az).s, 0);
    expect(
      end.road.dx * Math.sin(road.heading) + end.road.dz * -Math.cos(road.heading),
    ).toBeCloseTo(0, 6);
    // Its edges clear the asphalt together (no sliver alongside the road), and the first full row is at the mouth.
    expect(Math.abs(mouth.exit[0] - mouth.exit[1])).toBeLessThan(2);
    expect(end.road.stopBar).toBe(true);
    // The barrier stands across its end, on the axis, turned along it.
    const barrier = plan.placements.find((p) => p.prop === 'roadClosedBarrier')!;
    expect(barrier).toBeDefined();
    const along = (barrier.x - end.road.ax) * end.road.dx + (barrier.z - end.road.az) * end.road.dz;
    const across =
      (barrier.x - end.road.ax) * -end.road.dz + (barrier.z - end.road.az) * end.road.dx;
    expect(Math.abs(along - (length - 1.2))).toBeLessThan(0.01);
    expect(Math.abs(across)).toBeLessThan(0.01);
    expect(Math.sin(barrier.yaw)).toBeCloseTo(end.road.dx, 6);
    // It spans the road it closes, with a little over (the placement carries the width the model is built to).
    expect(barrier.variant).toBeCloseTo((end.road.width ?? 0) + 0.8, 6);
    // And it is no road for riders: well clear of the race road's shoulder.
    expect(roadReach(track, barrier.x, barrier.z).distance).toBeGreaterThan(14);
  });
});

describe('filling a mouth: ear clipping', () => {
  const area = (pts: readonly (readonly [number, number])[], tris: number[][]): number =>
    tris.reduce((sum, [a, b, c]) => {
      const [p, q, r] = [pts[a!]!, pts[b!]!, pts[c!]!];
      return sum + Math.abs((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])) / 2;
    }, 0);

  it('covers a square exactly, whichever way round it is wound', () => {
    const sq: [number, number][] = [
      [0, 0],
      [4, 0],
      [4, 4],
      [0, 4],
    ];
    expect(area(sq, earClip(sq))).toBeCloseTo(16, 9);
    expect(area([...sq].reverse(), earClip([...sq].reverse()))).toBeCloseTo(16, 9);
  });

  it('covers a concave L exactly (a fan from one corner would not)', () => {
    const l: [number, number][] = [
      [0, 0],
      [6, 0],
      [6, 2],
      [2, 2],
      [2, 6],
      [0, 6],
    ];
    const tris = earClip(l);
    expect(tris).toHaveLength(4);
    expect(area(l, tris)).toBeCloseTo(6 * 2 + 2 * 4, 9);
  });
});
