import { expect, it } from 'vitest';
import { Box3, Color, Triangle, Vector3 } from 'three';
import { bicycle } from './props/buildingKit';
import { wholeBike } from './props/townKit';
import { PALETTE } from './palette';
import { PropBuilder } from './props/propKit';

function wall() {
  const b = new PropBuilder();
  bicycle(b, 0, 0, 0);
  return b.build();
}
it('plants both wall-bike tires with the correct 990 mm wheelbase', () => {
  const p = wall().getAttribute('position');
  // The first two eight-segment wheels; six triangles per square tube.
  const wheels = [0, 1].map((w) => {
    const box = new Box3();
    for (let i = w * 8 * 18; i < (w + 1) * 8 * 18; i++)
      box.expandByPoint(new Vector3().fromBufferAttribute(p, i));
    return box;
  });
  for (const box of wheels) expect(Math.abs(box.min.y)).toBeLessThan(1e-6);
  expect(wheels[1]!.getCenter(new Vector3()).x - wheels[0]!.getCenter(new Vector3()).x).toBeCloseTo(
    0.99,
    5,
  );
});
it('leans the wall bike into its wall 350 mm behind the placement', () => {
  const g = wall();
  g.computeBoundingBox();
  expect(g.boundingBox!.min.z).toBeCloseTo(-0.35, 5);
  const p = g.getAttribute('position');
  const low: number[] = [],
    high: number[] = [];
  for (let i = 0; i < 8 * 18; i++) {
    if (p.getY(i) < 0.1) low.push(p.getZ(i));
    if (p.getY(i) > 0.6) high.push(p.getZ(i));
  }
  expect(Math.max(...high)).toBeLessThan(Math.min(...low) - 0.08);
});
it('supports the wall-bike saddle instead of leaving it above the frame', () => {
  const g = wall();
  const p = g.getAttribute('position');
  // A frame or post vertex must reach the saddle underside near the seat center.
  const points = Array.from({ length: p.count }, (_, i) => new Vector3().fromBufferAttribute(p, i));
  // Compare nearest non-saddle vertex to the saddle bottom corners (same topology after rigid placement).
  const saddleStart = 19 * 18;
  const saddle = points.slice(saddleStart, saddleStart + 30);
  const center = new Box3().setFromPoints(saddle).getCenter(new Vector3());
  let gap = Infinity;
  for (let i = 0; i < points.length; i += 3) {
    if (i >= saddleStart && i < saddleStart + 30) continue;
    const closest = new Triangle(points[i]!, points[i + 1]!, points[i + 2]!).closestPointToPoint(
      center,
      new Vector3(),
    );
    gap = Math.min(gap, closest.distanceTo(center));
  }
  expect(gap).toBeLessThan(0.025);
});
it('plants both tires of the town bike after joining its halves', () => {
  const b = new PropBuilder();
  wholeBike(b, 0, 0, 0);
  const g = b.build();
  const p = g.getAttribute('position');
  const colors = g.getAttribute('color');
  const tire = new Color(new Color(PALETTE.tire).multiplyScalar(0.92).getHex());
  const bottoms = [Infinity, Infinity];
  for (let i = 0; i < p.count; i++) {
    // Tire-colored vertices only: a frame tube or pedal cannot hide a floating tire.
    const color = new Color().setRGB(colors.getX(i), colors.getY(i), colors.getZ(i));
    if (Math.abs(color.r - tire.r) + Math.abs(color.g - tire.g) + Math.abs(color.b - tire.b) > 1e-6)
      continue;
    const side = p.getX(i) < 0 ? 0 : 1;
    bottoms[side] = Math.min(bottoms[side]!, p.getY(i));
  }
  for (const y of bottoms) expect(Math.abs(y)).toBeLessThan(1e-6);
});
