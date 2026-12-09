import { expect, it } from 'vitest';
import { farmhouse } from './farmBuildings';
import { farmhouseNear } from './buildingKit';
import { parkedBike } from './parkedBike';
import { gantryLump } from './streetKit';
import { guardrail } from './fences';
import { rockOutcrop } from './nature';
import { PropBuilder } from './propKit';
import { BIKE } from '../riderRound';
import { Vector3 } from 'three';
const points = (build: (b: PropBuilder) => void) => {
  const b = new PropBuilder();
  build(b);
  const p = b.build().getAttribute('position');
  return Array.from({ length: p.count }, (_, i) => new Vector3().fromBufferAttribute(p, i));
};
for (const near of [false, true])
  it(`farmhouse ${near} has upstairs side and rear openings`, () => {
    const p = points((b) => (near ? farmhouseNear(b, 0) : farmhouse(b)));
    for (const side of [-1, 1])
      expect(
        p.filter(
          (v) =>
            v.x * side > 3.61 && v.x * side < 3.8 && v.y > 3.8 && v.y < 5.15 && Math.abs(v.z) < 3.4,
        ).length,
      ).toBeGreaterThan(12);
    expect(
      p.filter((v) => v.z < -4.51 && Math.abs(v.x) < 3 && v.y > 0.5 && v.y < 5.15).length,
    ).toBeGreaterThan(16);
  });
it('parked drop bars reach forward and curl below the tops', () => {
  const p = points((b) => parkedBike(b));
  const x = -BIKE.barClamp[1],
    y = BIKE.barClamp[0];
  expect(p.some((v) => Math.abs(v.z) > 0.17 && v.x > x + 0.055 && v.y < y - 0.07)).toBe(true);
  expect(p.some((v) => Math.abs(v.z) > 0.17 && v.x < x + 0.01 && v.y < y - 0.12)).toBe(true);
});
for (const near of [false, true])
  it(`gantry ${near} has wide bases and hollow uprights`, () => {
    const g = gantryLump([], near).build();
    g.computeBoundingBox();
    expect(g.boundingBox!.max.z).toBeGreaterThanOrEqual(0.85);
    const p = g.getAttribute('position');
    const middle = Array.from({ length: p.count }, (_, i) =>
      new Vector3().fromBufferAttribute(p, i),
    ).filter((v) => v.y > 1 && v.y < 5 && Math.abs(Math.abs(v.x) - 4.5) < 0.4);
    expect(middle.length).toBeGreaterThanOrEqual(24);
  });
it('guardrail exposes two W crests and a recessed middle', () => {
  const p = points((b) => guardrail(b, 3)).filter((v) => Math.abs(v.z) < 0.001);
  expect(new Set(p.map((v) => v.y.toFixed(3))).size).toBeGreaterThanOrEqual(7);
});
it('outcrop summit heights have substantial slope variation', () => {
  const p = points((b) => rockOutcrop(b, 0)).filter((v) => v.y > 1.8);
  expect(Math.max(...p.map((v) => v.y)) - Math.min(...p.map((v) => v.y))).toBeGreaterThan(0.65);
});
