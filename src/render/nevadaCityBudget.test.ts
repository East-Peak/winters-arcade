import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { loadWidthTrack } from '../courseDraft/widthFiles';
import { registerCourseLook } from './defaultLook';
import { planFrontage } from './frontagePlan';
import type { Placement } from './roadside';
import { PropBuilder } from './props/propKit';
import { PROP_LIBRARY } from './props/index';
import { frontageBuilding } from './props/residential';
import { plantSmooth, SMOOTH_PROPS, SCALED_FLAT } from './props/smoothProps';
import { spectator, type SpectatorPose } from './props/spectators';
import { PERSON_SCALE } from './personBody';
import { toWorld } from '../track/query';

const read = (id: string, file: string) =>
  JSON.parse(readFileSync(`courses-src/${id}/out/${file}.json`, 'utf8'));
/** Same flat 96 m, street 48 m and people 32 m cells as buildProps; the urbanBudget
 * view envelope is conservative, not a WebGL or phone performance measurement. */
function batches(placements: readonly Placement[]) {
  const cells = new Map<string, { x: number; z: number; radius: number }[]>();
  const add = (key: string, x: number, z: number, radius: number) =>
    cells.set(key, [...(cells.get(key) ?? []), { x, z, radius }]);
  for (const p of placements) {
    const b = new PropBuilder();
    b.at(
      [p.x, 0, p.z],
      p.yaw,
      () => {
        if (p.building) {
          const v = p.building;
          frontageBuilding(b, v.width, v.depth, v.height, v.home, false, v.frontage, p.variant);
        } else if (p.prop.startsWith('spectator:'))
          spectator(b, p.prop.slice(10) as SpectatorPose, p.variant ?? 0, p.lowDetail);
        else if (p.prop in SMOOTH_PROPS) plantSmooth(b, p, placements);
        else PROP_LIBRARY.find((v) => v.id === p.prop)!.build(b, p.variant);
      },
      SCALED_FLAT.has(p.prop) ? PERSON_SCALE : 1,
    );
    const parent = `${Math.floor(p.x / 96)},${Math.floor(p.z / 96)}`;
    const g = b.buildBase();
    if (g.getAttribute('position').count) add(`${parent}:flat`, p.x, p.z, 20);
    g.dispose();
    for (const f of b.figures) {
      const size = f.tag === 'people' ? 32 : f.tag.startsWith('trees') ? 96 : 48;
      const x = f.matrix.elements[12]!,
        z = f.matrix.elements[14]!;
      add(`${parent}:${size}:${Math.floor(x / size)},${Math.floor(z / size)}`, x, z, 20);
    }
  }
  return [...cells.values()].map((rows) => {
    const x = (Math.min(...rows.map((p) => p.x)) + Math.max(...rows.map((p) => p.x))) / 2;
    const z = (Math.min(...rows.map((p) => p.z)) + Math.max(...rows.map((p) => p.z))) / 2;
    return { x, z, radius: Math.max(...rows.map((p) => Math.hypot(p.x - x, p.z - z) + p.radius)) };
  });
}
const visible = (cells: ReturnType<typeof batches>, eye: ReturnType<typeof toWorld>) =>
  cells.filter((b) => {
    const x = b.x - eye.x,
      z = b.z - eye.z;
    const depth = x * Math.sin(eye.heading) - z * Math.cos(eye.heading);
    const across = x * Math.cos(eye.heading) + z * Math.sin(eye.heading);
    return (
      depth + b.radius >= -20 &&
      depth - b.radius <= 580 &&
      Math.abs(across) <= Math.max(0, depth + 20) * 1.27 + b.radius * 2
    );
  }).length;
it('pins Nevada City per-view frontage call deltas against the previous recipe', () => {
  const id = 'nevada-city';
  const track = loadWidthTrack(new URL('../../courses-src/nevada-city/', import.meta.url));
  const data = read(id, 'frontage'),
    game = read(id, 'game');
  const beforeTrack = {
    ...track,
    course: { ...track.course, id: 'nevada-before' as typeof track.course.id },
  };
  registerCourseLook('nevada-before', read(id, 'look'));
  registerCourseLook(id, read(id, 'look'));
  const before = batches(
    planFrontage(beforeTrack, data, 'city-streets', game.corners, PERSON_SCALE).placements,
  );
  const after = batches(
    planFrontage(track, data, 'city-streets', game.corners, PERSON_SCALE).placements,
  );
  const stations = [
    ...[0.06, 0.28, 0.55, 0.87].map((f) => f * track.length),
    track.length - 35,
    game.corners[0].gameM,
  ];
  const rows = stations.map((s) => {
    const eye = toWorld(track, s, 0),
      old = visible(before, eye),
      next = visible(after, eye);
    return { before: old, after: next, delta: next - old };
  });
  console.log('Nevada City frontage views', rows, 'whole-course', before.length, after.length);
  expect(rows.every((r) => r.after < 90)).toBe(true);
  expect(rows).toMatchInlineSnapshot(`
    [
      {
        "after": 48,
        "before": 35,
        "delta": 13,
      },
      {
        "after": 35,
        "before": 21,
        "delta": 14,
      },
      {
        "after": 32,
        "before": 36,
        "delta": -4,
      },
      {
        "after": 14,
        "before": 22,
        "delta": -8,
      },
      {
        "after": 10,
        "before": 12,
        "delta": -2,
      },
      {
        "after": 31,
        "before": 32,
        "delta": -1,
      },
    ]
  `);
});
