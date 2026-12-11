import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { buildCompiledCourse } from '../track/courses/compiled';
import { registerCourseLook, urbanStyle } from './defaultLook';
import { planUrban } from './urbanPlan';
import { PROP_LIBRARY } from './props/index';
import { PropBuilder } from './props/propKit';
import { BUILDING_NEAR } from './props/buildingKit';
import { crowdBarrierLump, lampPostLump } from './props/streetKit';
import { treeLump } from './props/treeKit';
import { PERSON_SCALE } from './personBody';
import { plantSmooth } from './props/smoothProps';

it('bounds the existing kits inside the planner envelopes, including all near furniture', () => {
  for (const id of ['brickStorefront', 'roundedCornerBlock', 'officeBlock']) {
    for (const seed of [0, 1, 2]) {
      const b = new PropBuilder();
      if (id === 'officeBlock') PROP_LIBRARY.find((p) => p.id === id)!.build(b);
      else BUILDING_NEAR[id]!(b, seed);
      const geometry = b.build();
      geometry.computeBoundingBox();
      const box = geometry.boundingBox!;
      expect(Math.max(Math.abs(box.min.x), Math.abs(box.max.x))).toBeLessThanOrEqual(
        id === 'officeBlock' ? 17.5 : 8.5,
      );
      expect(Math.max(Math.abs(box.min.z), Math.abs(box.max.z))).toBeLessThanOrEqual(
        id === 'officeBlock' ? 15 : 10.5,
      );
      geometry.dispose();
    }
  }
});

it('keeps urban dressing within a bounded share of the 200k triangle / 345 call frame limits', () => {
  const counts = new Map<string, [number, number]>();
  const count = (id: string): [number, number] => {
    const cached = counts.get(id);
    if (cached) return cached;
    const values = [true, false].map((near) => {
      if (id === 'crowdBarrier' || id === 'lampPost' || id === 'yardTree') {
        const g = (
          id === 'crowdBarrier'
            ? crowdBarrierLump(near)
            : id === 'lampPost'
              ? lampPostLump(near)
              : treeLump('valleyOak', 0, 2, near)
        ).build();
        const n = (g.index?.count ?? g.getAttribute('position').count) / 3;
        g.dispose();
        return n;
      }
      const b = new PropBuilder();
      if (['streetBench', 'streetPlanter', 'parkedBikes'].includes(id)) {
        plantSmooth(b, { prop: id, x: 0, y: 0, z: 0, s: 0, lateral: 0, yaw: 0 }, []);
        const f = b.figures[0]!;
        const g = near ? f.geometry : f.far!;
        return (g.index?.count ?? g.getAttribute('position').count) / 3;
      }
      if (near && BUILDING_NEAR[id]) BUILDING_NEAR[id]!(b, 0, false);
      else PROP_LIBRARY.find((p) => p.id === id)!.build(b);
      return b.triangleCount;
    }) as [number, number];
    counts.set(id, values);
    return values;
  };
  const rows = [];
  for (const id of readdirSync('courses-src')) {
    const path = `courses-src/${id}/out/`;
    if (!existsSync(`${path}game.json`)) continue;
    const read = (file: string) => JSON.parse(readFileSync(`${path}${file}.json`, 'utf8'));
    const game = read('game');
    if (game.kind !== 'criterium') continue;
    const track = buildCompiledCourse(id, game, read('road')).build(1);
    registerCourseLook(id, read('look'));
    const plan = planUrban(track, urbanStyle(track.course), game.corners, PERSON_SCALE);
    const tiles = new Map<string, typeof plan.placements>();
    for (const p of plan.placements) {
      const size = p.prop === 'yardTree' || p.prop === 'officeBlock' ? 96 : 48;
      const key = `${Math.floor(p.x / size)},${Math.floor(p.z / size)},${p.prop === 'yardTree' ? 'tree' : p.prop === 'officeBlock' ? 'flat' : 'thing'}`;
      const row = tiles.get(key) ?? [];
      row.push(p);
      tiles.set(key, row);
    }
    // Bounds and both LOD totals are invariant across camera samples.
    const batches = [...tiles.values()].map((row) => {
      const xs = row.map((p) => p.x),
        zs = row.map((p) => p.z);
      const dx = Math.max(...xs) - Math.min(...xs),
        dz = Math.max(...zs) - Math.min(...zs);
      return {
        x: (Math.min(...xs) + Math.max(...xs)) / 2,
        z: (Math.min(...zs) + Math.max(...zs)) / 2,
        halfDiagonal: Math.hypot(dx, dz) / 2,
        nearDistance: row[0]!.prop === 'yardTree' ? 115 : 80,
        nearTriangles: row.reduce((n, p) => n + count(p.prop)[0], 0),
        farTriangles: row.reduce((n, p) => n + count(p.prop)[1], 0),
      };
    });
    let worst = 0,
      calls = 0;
    for (const eye of track.samples.filter((_, i) => i % 4 === 0)) {
      let triangles = 0,
        visible = 0;
      for (const batch of batches) {
        const { x, z, halfDiagonal } = batch;
        // Same 48 m street / 96 m tree batches and 20 m margin as buildProps;
        // include hysteresis and 20 m camera offset.
        const near = Math.hypot(eye.x - x, eye.z - z) - halfDiagonal - 20 <= batch.nearDistance;
        if (Math.hypot(eye.x - x, eye.z - z) > 1000) continue;
        const ex = x - eye.x,
          ez = z - eye.z;
        const depth = ex * Math.sin(eye.heading) - ez * Math.cos(eye.heading);
        const across = ex * Math.cos(eye.heading) + ez * Math.sin(eye.heading);
        const radius = halfDiagonal + 40;
        // Wide 71-degree vertical FOV at 16:9, plus the batch sphere and camera lag.
        if (
          depth + radius >= -20 &&
          depth - radius <= 580 &&
          Math.abs(across) <= Math.max(0, depth + 20) * 1.27 + radius * 2
        )
          visible++;
        triangles += near ? batch.nearTriangles : batch.farTriangles;
      }
      worst = Math.max(worst, triangles);
      calls = Math.max(calls, visible);
    }
    // Estimate at the budget harness's 16:9 viewport: 1 km contains the 560 m fog
    // volume at up to 71 degrees vertical FOV, tile radii and camera offset included.
    // Count everything within it, including objects behind the camera.
    expect.soft(worst, id).toBeLessThan(125000);
    expect.soft(calls, id).toBeLessThan(90);
    rows.push({
      id,
      buildings: plan.buildings.length,
      props: plan.placements.length,
      triangles: worst,
      calls,
    });
  }
  console.table(rows);
  console.log(Object.fromEntries(counts));
  // Single worker (2026-12-10): 2.02 s after caching tile bounds/totals;
  // ~1.98 s of the profile was planUrban across all 22 criteriums.
}, 9_000);
