import { describeProps } from './propHarness';
import { residentialProps, frontageBuilding } from './residential';
import { PropBuilder } from './propKit';
import { expect, it } from 'vitest';
describeProps('residential and park', residentialProps);
it('keeps surveyed buildings within the reserved footprint', () => {
  for (const home of [true, false])
    for (const [width, depth] of [
      [4, 5],
      [18, 30],
    ]) {
      const b = new PropBuilder();
      frontageBuilding(b, width, depth, 6, home);
      const g = b.build();
      g.computeBoundingBox();
      expect(g.boundingBox!.max.x).toBeLessThanOrEqual(width! / 2 + 0.02);
      expect(g.boundingBox!.max.z).toBeLessThanOrEqual(depth! / 2 + 0.02);
      expect(b.triangleCount).toBeLessThan(100);
      g.dispose();
    }
});
it('dresses measured retail boxes as brick storefronts with awnings', () => {
  const office = new PropBuilder(),
    retail = new PropBuilder();
  frontageBuilding(office, 10, 8, 3, false);
  frontageBuilding(retail, 10, 8, 3, false, false, 'main-street/retail');
  expect(retail.triangleCount).toBeGreaterThan(office.triangleCount);
  expect(retail.build().getAttribute('color').array).not.toEqual(
    office.build().getAttribute('color').array,
  );
});
it('offers six wall colors, roof colors and distinct bounded house plans', () => {
  const colors = new Set<string>(),
    shapes = new Set<string>();
  for (let variant = 0; variant < 24; variant++) {
    const b = new PropBuilder();
    frontageBuilding(b, 12, 8, 3, true, false, undefined, variant);
    const g = b.build();
    g.computeBoundingBox();
    expect(g.boundingBox!.min.x).toBeGreaterThanOrEqual(-6.02);
    expect(g.boundingBox!.max.x).toBeLessThanOrEqual(6.02);
    expect(g.boundingBox!.min.z).toBeGreaterThanOrEqual(-4.02);
    expect(g.boundingBox!.max.z).toBeLessThanOrEqual(4.02);
    expect(b.triangleCount).toBeLessThanOrEqual(150);
    colors.add(JSON.stringify(Array.from(g.getAttribute('color').array)));
    shapes.add(JSON.stringify(Array.from(g.getAttribute('position').array)));
    g.dispose();
  }
  expect(colors.size).toBeGreaterThanOrEqual(6);
  expect(shapes.size).toBeGreaterThanOrEqual(4);
});
