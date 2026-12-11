import { registerInspectionLook } from '../app/inspectionLook';
import { urbanStyle } from './defaultLook';
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { buildCompiledCourse } from '../track/courses/compiled';
import { FRONTAGE_COURSES } from './frontageLook';
import { planFrontage } from './frontagePlan';
import { PropBuilder } from './props/propKit';
import { PROP_LIBRARY } from './props/index';
import { plantSmooth, SMOOTH_PROPS } from './props/smoothProps';
import { frontageBuilding, parkFacility } from './props/residential';
import { spectator, type SpectatorPose } from './props/spectators';
import { PERSON_SCALE } from './personBody';

it.each(FRONTAGE_COURSES)(
  'bounds all-course geometry and merged draw calls (no culling credit): %s',
  async (id) => {
    const read = (f: string) => JSON.parse(readFileSync(`courses-src/${id}/out/${f}.json`, 'utf8'));
    const game = read('game'),
      compiled = buildCompiledCourse(id, game, read('road'));
    await registerInspectionLook(compiled);
    const track = compiled.build(1);
    const plan = planFrontage(
      track,
      read('frontage'),
      urbanStyle(track.course),
      game.corners,
      PERSON_SCALE,
    );
    const batches = new Set<string>();
    let near = 0,
      far = 0;
    for (const p of plan.placements) {
      const b = new PropBuilder();
      b.at([p.x, 0, p.z], p.yaw, () => {
        if (p.building) {
          const v = p.building;
          if (v.facility) parkFacility(b, v.width, v.depth, v.facility === 'parkPond');
          else
            frontageBuilding(b, v.width, v.depth, v.height, v.home, false, v.frontage, p.variant);
        } else if (p.prop.startsWith('spectator:'))
          spectator(b, p.prop.slice(10) as SpectatorPose, p.variant ?? 0, p.lowDetail);
        else if (p.prop in SMOOTH_PROPS) plantSmooth(b, p, plan.placements);
        else PROP_LIBRARY.find((v) => v.id === p.prop)!.build(b, p.variant);
      });
      const g = b.build(),
        n = (g.index?.count ?? g.getAttribute('position').count) / 3;
      const box = plan.occupied.find(
        (q) => q.prop === p.prop && q.s === p.s && q.lateral === p.lateral,
      )!;
      const distant = b.bakeFigures(true);
      for (const geometry of [g, ...(distant ? [distant] : [])]) {
        const positions = geometry.getAttribute('position');
        let over = 0;
        for (let i = 0; i < positions.count; i++) {
          const dx = positions.getX(i) - box.x,
            dz = positions.getZ(i) - box.z;
          over = Math.max(
            over,
            Math.abs(dx * Math.cos(box.yaw) - dz * Math.sin(box.yaw)) - box.hx,
            Math.abs(dx * Math.sin(box.yaw) + dz * Math.cos(box.yaw)) - box.hz,
          );
        }
        expect(over, p.prop).toBeLessThan(0.001);
      }
      distant?.dispose();
      near += n;
      const base = b.buildBase();
      const flat = (base.index?.count ?? base.getAttribute('position').count) / 3;
      far +=
        flat +
        b.figures.reduce(
          (n, f) =>
            n +
            ((f.far ?? f.geometry).index?.count ??
              (f.far ?? f.geometry).getAttribute('position').count) /
              3,
          0,
        );
      if (flat) batches.add(`flat:${Math.floor(p.x / 96)}:${Math.floor(p.z / 96)}`);
      for (const f of b.figures) {
        const tree = f.tag.startsWith('trees'),
          size = tree ? 96 : 48;
        batches.add(
          `${tree ? 'tree' : 'smooth'}:${Math.floor(f.matrix.elements[12]! / size)}:${Math.floor(f.matrix.elements[14]! / size)}`,
        );
      }
      base.dispose();
      g.dispose();
    }
    // Reserve at least 75k triangles and 255 calls for road, terrain, riders and race fixtures.
    expect(near).toBeLessThan(id === 'cats-hill-classic' ? 60000 : 125000);
    expect(far).toBeLessThan(125000);
    expect(batches.size).toBeLessThan(90);
    console.log(id, {
      placements: plan.placements.length,
      mapped: plan.buildings.filter((b) => b.building).length,
      near,
      far,
      calls: batches.size,
    });
  },
  // Single worker (2026-12-10): Pine Flat 2.9 s, including ~2 s in
  // planFrontage (also player loading work); full geometry coverage is intentional.
  12_000,
);
