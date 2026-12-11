import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { pieces } from '../track/course';
import { toWorld } from '../track/query';
import { buildCompiledCourse } from '../track/courses/compiled';
import type { Vec3 } from './meshBuilder';
import { registerCourseLook, urbanStyle } from './defaultLook';
import { boxesOverlap, planUrban, type StreetBox } from './urbanPlan';
import { sidewalkContains } from './streetOccupancy';
import { plantSmooth } from './props/smoothProps';
import { PROP_LIBRARY } from './props/index';
import { PERSON_SCALE } from './personBody';
import type { Placement } from './roadside';
import { BUILDING_NEAR, buildingSeed } from './props/buildingKit';
import { PropBuilder } from './props/propKit';
import { furnitureOf, type Rect } from './props/townFurniture';

/** Measure the rendered pieces, not the planner's claimed dimensions. */
function measuredFurniture(prop: string, seed: number): Rect[] {
  const spots = furnitureOf(prop, seed);
  const ranges: { kind: Rect['kind']; from: number; to: number }[] = [];
  class Measured extends PropBuilder {
    override at(position: Vec3, yaw: number, fn: () => void, scale = 1): this {
      const [x, y, z] = position;
      const spot = spots.find((r) => {
        const cx = (r.x0 + r.x1) / 2,
          cz = (r.z0 + r.z1) / 2;
        return (
          y === 0 &&
          ((Math.abs(x - cx) < 1e-6 && Math.abs(z - cz) < 1e-6) ||
            (r.kind === 'rack' &&
              Math.abs(z - cz - 0.2) < 1e-6 &&
              (Math.abs(x - cx + 0.4) < 1e-6 || Math.abs(x - cx - 0.55) < 1e-6)))
        );
      });
      const from = this.triangleCount * 3;
      super.at(position, yaw, fn, scale);
      if (spot) ranges.push({ kind: spot.kind, from, to: this.triangleCount * 3 });
      return this;
    }
  }
  const b = new Measured();
  BUILDING_NEAR[prop]!(b, seed);
  const g = b.build(),
    pos = g.getAttribute('position');
  const result = spots.map(({ kind }) => {
    const xs: number[] = [],
      zs: number[] = [];
    for (const r of ranges.filter((r) => r.kind === kind))
      for (let i = r.from; i < r.to; i++) {
        xs.push(pos.getX(i));
        zs.push(pos.getZ(i));
      }
    expect(xs.length).toBeGreaterThan(0);
    return {
      kind,
      x0: Math.min(...xs),
      x1: Math.max(...xs),
      z0: Math.min(...zs),
      z1: Math.max(...zs),
    };
  });
  g.dispose();
  return result;
}

const read = (id: string, file: string) =>
  JSON.parse(readFileSync(`courses-src/${id}/out/${file}.json`, 'utf8'));
const ids = readdirSync('courses-src').filter(
  (id) => existsSync(`courses-src/${id}/out/game.json`) && read(id, 'game').kind === 'criterium',
);

it('keeps every rendered downtown furniture footprint clear of facades and other props', () => {
  const measured = new Map<string, Rect[]>();
  const rows = [];
  for (const id of ids) {
    const game = read(id, 'game');
    const track = buildCompiledCourse(id, game, read(id, 'road')).build(1);
    registerCourseLook(id, read(id, 'look'));
    const plan = planUrban(track, urbanStyle(track.course), game.corners);
    const props: StreetBox[] = [];
    const walls = plan.buildings.map((b) => ({
      ...b,
      hx: b.prop === 'brickStorefront' ? 7.6 : 7.5,
      hz: 5.2,
    }));
    for (const b of plan.buildings.filter((b) => b.prop !== 'officeBlock')) {
      const seed = buildingSeed(b.s),
        key = `${b.prop}|${seed}`;
      if (!measured.has(key)) measured.set(key, measuredFurniture(b.prop, seed));
      for (const r of measured.get(key)!) {
        const x = (r.x0 + r.x1) / 2,
          z = (r.z0 + r.z1) / 2;
        props.push({
          ...b,
          prop: r.kind,
          x: b.x + x * Math.cos(b.yaw) + z * Math.sin(b.yaw),
          z: b.z - x * Math.sin(b.yaw) + z * Math.cos(b.yaw),
          hx: (r.x1 - r.x0) / 2,
          hz: (r.z1 - r.z0) / 2,
        });
      }
    }
    const counts = { bench: 0, planter: 0, rack: 0 };
    for (let i = 0; i < props.length; i++) {
      const p = props[i]!;
      counts[p.prop as Rect['kind']] += walls.filter((w) => boxesOverlap(p, w)).length;
      counts[p.prop as Rect['kind']] += props.slice(i + 1).filter((q) => boxesOverlap(p, q)).length;
    }
    rows.push({ id, ...counts });
  }
  console.table(rows);

  expect(rows.filter((r) => r.bench + r.planter + r.rack > 0)).toEqual([]);
}, 20000);

/** Include the actual scale, asymmetric origin and rotation. Trees reserve their trunk, not overhead foliage. */
function drawnBox(p: Placement): StreetBox {
  const b = new PropBuilder();
  if (p.prop === 'officeBlock') PROP_LIBRARY.find((s) => s.id === p.prop)!.build(b);
  else plantSmooth(b, p, []);
  const g = b.figures.length
    ? b.figures[0]!.geometry.clone().applyMatrix4(b.figures[0]!.matrix)
    : b.build();
  const pos = g.getAttribute('position');
  const xs: number[] = [],
    zs: number[] = [];
  for (let i = 0; i < pos.count; i++) {
    if (p.prop === 'yardTree' && pos.getY(i) > 1) continue;
    xs.push(pos.getX(i));
    zs.push(pos.getZ(i));
  }
  const x0 = Math.min(...xs),
    x1 = Math.max(...xs),
    z0 = Math.min(...zs),
    z1 = Math.max(...zs);
  const x = (x0 + x1) / 2,
    z = (z0 + z1) / 2;
  g.dispose();
  return {
    ...p,
    x: p.x + x * Math.cos(p.yaw) + z * Math.sin(p.yaw),
    z: p.z - x * Math.sin(p.yaw) + z * Math.cos(p.yaw),
    hx: (x1 - x0) / 2,
    hz: (z1 - z0) / 2,
  };
}

it('scans actual urban render footprints on every compiled criterium, with 15 cm clearance', () => {
  const rows = [];
  for (const id of ids) {
    const game = read(id, 'game');
    const track = buildCompiledCourse(id, game, read(id, 'road')).build(1);
    registerCourseLook(id, read(id, 'look'));
    const plan = planUrban(track, urbanStyle(track.course), game.corners, PERSON_SCALE);
    expect(plan).toEqual(planUrban(track, urbanStyle(track.course), game.corners, PERSON_SCALE));
    // Business/airport scenes deliberately have no storefront furniture.
    if (urbanStyle(track.course) !== 'city-streets') {
      expect(plan.placements.some((p) => p.prop === 'parkedBikes')).toBe(false);
      rows.push({ id, bench: 0, planter: 0, rack: 0, overlaps: 0 });
      continue;
    }
    const boxes = plan.placements.map(drawnBox);
    for (const kind of ['finish', 'prime', 'kom', 'kite'] as const) {
      for (const { at } of pieces(track.course, kind))
        for (const side of [-1, 1]) {
          const p = toWorld(track, at, side * 4.6);
          boxes.push({
            prop: 'archPost',
            x: p.x,
            y: p.y,
            z: p.z,
            s: at,
            lateral: side * 4.6,
            yaw: 0,
            hx: 0.15,
            hz: 0.15,
          });
        }
    }
    const counts = { bench: 0, planter: 0, rack: 0, overlaps: 0 };
    for (let i = 0; i < boxes.length; i++) {
      const p = boxes[i]!;
      const kind =
        p.prop === 'streetBench'
          ? 'bench'
          : p.prop === 'streetPlanter'
            ? 'planter'
            : p.prop === 'parkedBikes'
              ? 'rack'
              : undefined;
      if (kind) {
        counts[kind]++;
        expect(sidewalkContains(track, p), `${id}: ${p.prop} off sidewalk at ${p.s}`).toBe(true);
      }
      for (const q of boxes.slice(i + 1)) {
        const overlap = boxesOverlap({ ...p, hx: p.hx + 0.15 - 1e-6, hz: p.hz + 0.15 - 1e-6 }, q);
        if (overlap) counts.overlaps++;
        expect.soft(overlap, `${id}: ${p.prop}@${p.s} / ${q.prop}@${q.s}`).toBe(false);
      }
    }
    expect(counts.bench).toBeGreaterThan(0);
    expect(counts.planter).toBeGreaterThan(0);
    expect(counts.rack).toBeGreaterThan(0);
    rows.push({ id, ...counts });
  }
  console.table(rows);
}, 60000);
