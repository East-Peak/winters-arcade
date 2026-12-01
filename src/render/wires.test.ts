import { describe, expect, it } from 'vitest';
import { loadTrack, toWorld } from '../track';
import { PropBuilder } from './props/propKit';
import { createTerrainField } from './terrainField';
import { addPowerWires } from './wires';

const track = loadTrack('winters');
const field = createTerrainField(track);
const crossing = { s: 2568, right: 79, left: 153 };

describe('the wires of a power crossing', () => {
  const b = new PropBuilder();
  addPowerWires(b, track, field, crossing);
  const pos = b.build().getAttribute('position');
  const points = Array.from({ length: pos.count }, (_, i) => [
    pos.getX(i),
    pos.getY(i),
    pos.getZ(i),
  ]);
  const road = toWorld(track, crossing.s, 0);

  it('are six conductors, two to a crossarm, between the two towers: a few hundred triangles', () => {
    expect(b.triangleCount).toBeGreaterThan(100);
    expect(b.triangleCount).toBeLessThan(400);
  });

  it('start at the right tower and end at the left one: 79 m and 153 m off the road', () => {
    const right = toWorld(track, crossing.s, crossing.right);
    const left = toWorld(track, crossing.s, -crossing.left);
    const nearest = (x: number, z: number): number =>
      Math.min(...points.map(([px, , pz]) => Math.hypot(px! - x, pz! - z)));
    expect(nearest(right.x, right.z)).toBeLessThan(7);
    expect(nearest(left.x, left.z)).toBeLessThan(7);
  });

  it('hang well above the road where they cross it, and sag below the arms in the middle', () => {
    const over = points.filter(([x, , z]) => Math.hypot(x! - road.x, z! - road.z) < 18);
    expect(over.length).toBeGreaterThan(0);
    for (const [, y] of over) expect(y! - road.y).toBeGreaterThan(7);
    const high = Math.max(...points.map(([, y]) => y!));
    const lowest = Math.min(...over.map(([, y]) => y!));
    expect(lowest).toBeLessThan(high - 3);
  });
});
