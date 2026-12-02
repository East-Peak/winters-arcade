import { describe, expect, it } from 'vitest';
import { loadTrack } from '../track';
import { Color } from 'three';
import { PALETTE } from './palette';
import { PropBuilder } from './props/propKit';
import { OVERPASS_HALF_LENGTH } from './props/structures';
import { addArm, roadReach } from './armMesh';
import { addHighway, DECK, planHighway, type HighwayPlan } from './bank';
import { sceneryFor } from './sceneryRecipes';
import { shoulderAt } from './sceneryZones';
import { createTerrainField } from './terrainField';

const track = loadTrack('winters');
const field = createTerrainField(track);
const table = sceneryFor(track.course);
const set = table.zones.flatMap((z) => z.recipe.roadside).find((r) => r.id === 'interstate')!;
const plan = planHighway(track, field, set, 1098) as HighwayPlan;

/** Lateral offset (positive right) and lap distance of a world point against the race road. */
const against = (x: number, z: number) => {
  const probe = field.probe(x, z);
  const p = track.samples[Math.round(probe.s / track.step)]!;
  const lateral = (x - p.x) * Math.cos(p.heading) + (z - p.z) * Math.sin(p.heading);
  return { ...probe, lateral };
};

describe('the interstate line', () => {
  it('comes in from about 460 m at lap 293, 105 m at 469 and 54 m at 528, then runs 22 m off to 1000', () => {
    const offsetAt = toLine;
    expect(offsetAt(293)).toBeGreaterThan(420);
    expect(offsetAt(293)).toBeLessThan(500);
    expect(offsetAt(469)).toBeGreaterThan(90);
    expect(offsetAt(469)).toBeLessThan(125);
    expect(offsetAt(528)).toBeGreaterThan(45);
    expect(offsetAt(528)).toBeLessThan(66);
    for (const s of [580, 700, 850, 990]) {
      expect(offsetAt(s)).toBeGreaterThan(19);
      expect(offsetAt(s)).toBeLessThan(25);
    }
  });

  it('is only about a metre above the race road beside it', () => {
    for (const q of plan.points) {
      const r = against(q.x, q.z);
      if (r.s < 600 || r.s > 820 || Math.abs(r.lateral) > 40) continue;
      expect(q.y - r.roadY).toBeGreaterThan(0.8);
      expect(q.y - r.roadY).toBeLessThan(1.4);
    }
  });

  it('climbs gently onto the bridges: no grade over 8%, and about the deck height at the overpass', () => {
    for (let i = 1; i < plan.points.length; i++) {
      const [p, q] = [plan.points[i - 1]!, plan.points[i]!];
      expect(Math.abs(q.y - p.y) / Math.hypot(q.x - p.x, q.z - p.z)).toBeLessThan(0.08);
    }
    const bridge = plan.points.reduce((a, q) =>
      Math.hypot(q.x - plan.overpass.x, q.z - plan.overpass.z) <
      Math.hypot(a.x - plan.overpass.x, a.z - plan.overpass.z)
        ? q
        : a,
    );
    const ground = field.heightAt(bridge.x, bridge.z);
    expect(bridge.y - ground).toBeGreaterThan(DECK - 1.2);
    expect(bridge.y - ground).toBeLessThan(DECK + 0.8);
  });

  it('puts the overpass 45 to 75 m to the left of the turn, at about lap 1098, behind the corner', () => {
    const o = against(plan.overpass.x, plan.overpass.z);
    const turn = track.samples[Math.round(1110 / track.step)]!;
    const away = Math.hypot(plan.overpass.x - turn.x, plan.overpass.z - turn.z);
    expect(o.lateral).toBeLessThan(-30);
    expect(away).toBeGreaterThan(45);
    expect(away).toBeLessThan(75);
    expect(o.s).toBeGreaterThan(1060);
    expect(o.s).toBeLessThan(1140);
  });
});

describe('the bridge', () => {
  const centre = plan.overpass;
  const distance = (x: number, z: number): number => Math.hypot(x - centre.x, z - centre.z);

  it('has a node of the line at each end of the prop, so the highway meets it exactly', () => {
    const near = plan.points.filter(
      (p) => Math.abs(distance(p.x, p.z) - OVERPASS_HALF_LENGTH) < 0.01,
    );
    expect(near).toHaveLength(2);
  });

  it('leaves the bridge to the prop: no highway surface within the overpass length of its middle, so the opening shows', () => {
    const b = new PropBuilder();
    // The highway alone: the cross road runs under the bridge, and is drawn on its own.
    addHighway(() => b, field, {
      ...plan,
      crossRoad: { ...plan.crossRoad, bx: plan.crossRoad.ax, bz: plan.crossRoad.az },
    });
    const pos = b.build().getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      expect(distance(pos.getX(i), pos.getZ(i))).toBeGreaterThan(OVERPASS_HALF_LENGTH - 1.3);
    }
  });
});

describe('the cross road under the bridge', () => {
  const o = plan.overpass;
  const road = plan.crossRoad;
  const axis = { x: Math.sin(o.yaw), z: Math.cos(o.yaw) }; // the prop's opening axis, in the world

  it('runs along the opening: the prop is turned square to the cross road, within 2 degrees', () => {
    const along = Math.abs(road.dx * axis.x + road.dz * axis.z);
    expect(Math.acos(Math.min(1, along))).toBeLessThan((2 * Math.PI) / 180);
  });

  it('starts at the corner, passes through the middle of the bridge, and goes on 60 m or more beyond it', () => {
    // It starts at the corner, on the race road's own asphalt (its mouth is found where its edges leave it).
    expect(roadReach(track, road.ax, road.az).distance).toBeLessThan(3.5);
    const toMiddle = Math.hypot(o.x - road.ax, o.z - road.az);
    // The perpendicular distance from the bridge's middle to the road's line is nil.
    const off = Math.abs((o.x - road.ax) * road.dz - (o.z - road.az) * road.dx);
    expect(off).toBeLessThan(0.5);
    const beyond = Math.hypot(road.bx - o.x, road.bz - o.z);
    expect(beyond).toBeGreaterThan(60);
    expect(toMiddle).toBeGreaterThan(40);
  });

  it('is drawn: asphalt through the opening, between the abutment walls, with shoulders', () => {
    const b = new PropBuilder();
    addArm(() => b, field, track, plan.crossRoad);
    const g = b.build();
    const pos = g.getAttribute('position');
    const col = g.getAttribute('color');
    const asphalt = new Color(PALETTE.asphalt);
    let under = 0;
    for (let i = 0; i < pos.count; i++) {
      const [dx, dz] = [pos.getX(i) - o.x, pos.getZ(i) - o.z];
      const sideways = dx * Math.cos(o.yaw) - dz * Math.sin(o.yaw); // along the highway axis
      if (Math.hypot(dx, dz) > 30 || Math.hypot(dx, dz) < 1) continue;
      // Nothing of the cross road reaches the abutment walls (8.2 m from the middle).
      if (Math.abs(sideways) < 20) expect(Math.abs(sideways)).toBeLessThan(6.6);
      const near = [col.getX(i), col.getY(i), col.getZ(i)];
      if (Math.abs(near[0]! / asphalt.r - 1) < 0.2 && Math.abs(Math.abs(sideways) - 3.5) < 0.01)
        under++;
    }
    expect(under).toBeGreaterThan(4);
  });
});

describe('the highway and the race road', () => {
  it('keeps every raised slope, deck and skirt clear of the road and its shoulder, along the whole line', () => {
    const b = new PropBuilder();
    addHighway(() => b, field, plan);
    const p = b.build().getAttribute('position');
    let raised = 0;
    for (let i = 0; i < p.count; i++) {
      const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
      if (y - field.heightAt(x, z) < 0.6) continue;
      raised++;
      const near = field.probe(x, z);
      expect(near.distance, `raised point at ${Math.round(near.s)}`).toBeGreaterThanOrEqual(
        shoulderAt(table, near.s).out + 0.5,
      );
    }
    expect(raised).toBeGreaterThan(500);
  });
});

describe('the highway mesh', () => {
  const build = (): PropBuilder => {
    const b = new PropBuilder();
    addHighway(() => b, field, plan);
    return b;
  };

  it('is a few thousand triangles at most: 18 to each 20 m', () => {
    const b = build();
    expect(b.triangleCount).toBeGreaterThan(plan.points.length * 10);
    expect(b.triangleCount).toBeLessThan(plan.points.length * 18 + 260);
  });

  it('faces up: every strip looks up, the skirts look out and up', () => {
    const g = build().build();
    const n = g.getAttribute('normal');
    let up = 0;
    for (let i = 0; i < n.count; i += 3) if (n.getY(i) > 0.9) up++;
    expect(up).toBeGreaterThan(plan.points.length * 6);
  });

  it('has two separate carriageways of asphalt 9 m wide with a 10 m median between', () => {
    const b = build();
    const pos = b.build().getAttribute('position');
    // The first point's cross-section: asphalt vertices sit 5.3 and 14 m either side of the median.
    const p = plan.points[plan.points.length >> 1]!;
    const us = new Set<number>();
    for (let i = 0; i < pos.count; i++) {
      const [dx, dz] = [pos.getX(i) - p.x, pos.getZ(i) - p.z];
      if (Math.abs(dx * p.tx + dz * p.tz) > 0.01) continue;
      const u = Math.round((dx * -p.tz + dz * p.tx) * 10) / 10;
      us.add(u);
    }
    for (const u of [-14, -5.3, 5.3, 14]) expect(us.has(u)).toBe(true);
  });
});

/** The offset of the near carriageway's middle from the race road at lap `s`: the median's, less 9.5 m. */
function toLine(s: number): number {
  const p = track.samples[Math.round(s / track.step)]!;
  let best = Infinity;
  for (const q of plan.points) {
    const d = Math.hypot(q.x - p.x, q.z - p.z);
    // Only points that are abeam: the road's right-hand normal runs through them.
    const along = (q.x - p.x) * Math.sin(p.heading) - (q.z - p.z) * Math.cos(p.heading);
    if (Math.abs(along) < 12) best = Math.min(best, d);
  }
  return best - 9.5;
}
