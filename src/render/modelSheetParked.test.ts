import { expect, it } from 'vitest';
import { Box3, Vector3 } from 'three';
import { bicycle } from './props/buildingKit';
import { wholeBike } from './props/townKit';
import { BIKE } from './riderRound';
import { PropBuilder } from './props/propKit';

function bike(wall: boolean) {
  const b = new PropBuilder();
  (wall ? bicycle : wholeBike)(b, 0, 0, 0);
  return b.build();
}
// Each wheel assembly: 16 tire segments, four radial spokes, one hub, six triangles each.
const wheelVertices = (16 + 4 + 1) * 18;
it.each([false, true])(
  'plants both parked tires and keeps the race wheelbase (wall=%s)',
  (wall) => {
    const p = bike(wall).getAttribute('position');
    const wheels = [0, 1].map((w) =>
      new Box3().setFromPoints(
        Array.from({ length: wheelVertices }, (_, i) =>
          new Vector3().fromBufferAttribute(p, w * wheelVertices + i),
        ),
      ),
    );
    for (const box of wheels) expect(Math.abs(box.min.y)).toBeLessThan(0.001);
    expect(
      Math.abs(wheels[1]!.getCenter(new Vector3()).x - wheels[0]!.getCenter(new Vector3()).x),
    ).toBeCloseTo(BIKE.wheelbase, 5);
  },
);
it('leans into the wall without passing through it', () => {
  const g = bike(true);
  g.computeBoundingBox();
  expect(g.boundingBox!.min.z).toBeCloseTo(-0.35, 5);
  const p = g.getAttribute('position');
  const low: number[] = [],
    high: number[] = [];
  for (let i = 0; i < wheelVertices; i++) {
    if (p.getY(i) < 0.1) low.push(p.getZ(i));
    if (p.getY(i) > 0.6) high.push(p.getZ(i));
  }
  expect(Math.max(...high)).toBeLessThan(Math.min(...low) - 0.08);
});
it('keeps complete parked bikes inexpensive', () => {
  for (const wall of [false, true])
    expect(bike(wall).getAttribute('position').count / 3).toBeLessThanOrEqual(450);
});
