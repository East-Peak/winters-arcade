import { describe, expect, it } from 'vitest';
import { Mesh, Vector3 } from 'three';
import { buildSheetModel } from './modelSheetModels';
import { mailboxClusterLump } from './props/roadKit';
import { PropBuilder } from './props/propKit';
import { hayBarn, fruitStand } from './props/landmarks';
import { trussBridge } from './props/structures';
import { verticesOfColor } from './props/propHarness';
import { PROP } from './props/propPalette';

const points = (b: PropBuilder) => {
  const p = b.build().getAttribute('position');
  return Array.from({ length: p.count }, (_, i) => new Vector3().fromBufferAttribute(p, i));
};
describe('recognizable world-model structures', () => {
  for (const far of [false, true]) {
    it(`includes the animated windpump rotor in the ${far ? 'far' : 'near'} inspection assembly`, () => {
      const root = buildSheetModel({ id: 'windmill', kind: 'scenery', part: 'windmill', far });
      const wheel = root.getObjectByName('windmill-wheel') as Mesh;
      expect(wheel).toBeDefined();
      wheel.geometry.computeBoundingBox();
      expect(wheel.geometry.boundingBox!.max.x).toBeGreaterThan(1.5);
      expect(wheel.position.y).toBeCloseTo(9.4);
    });
    it(`keeps mailbox flags small and the roof arched at ${far ? 'far' : 'near'} LOD`, () => {
      const g = mailboxClusterLump(!far).build();
      const p = g.getAttribute('position');
      const red = g.getAttribute('color');
      const flags = Array.from({ length: p.count }, (_, i) => i).filter(
        (i) => red.getX(i) > 0.5 && red.getY(i) < 0.03,
      );
      expect(Math.max(...flags.map((i) => p.getY(i)))).toBeLessThanOrEqual(1.39);
      // Each box has a horizontal bottom rather than a diamond section at far distance.
      expect(
        Array.from({ length: p.count }, (_, i) => p.getY(i)).filter(
          (y) => Math.abs(y - 1.08) < 1e-5,
        ).length,
      ).toBeGreaterThanOrEqual(16);
    });
  }
  it('puts multiple roof beams above staggered hay courses', () => {
    const b = new PropBuilder();
    hayBarn(b);
    const p = points(b);
    expect(
      new Set(
        [...verticesOfColor(b, PROP.hay), ...verticesOfColor(b, PROP.hayDark)].map((i) =>
          p[i]!.y.toFixed(2),
        ),
      ).size,
    ).toBeGreaterThanOrEqual(4);
    expect(
      verticesOfColor(b, PROP.woodDark).filter((i) => p[i]!.y > 5.7 && Math.abs(p[i]!.z) < 0.2)
        .length,
    ).toBeGreaterThan(20);
  });
  it('ties truss sides together above and below the deck at interior panels', () => {
    const b = new PropBuilder();
    trussBridge(b, 1);
    const p = points(b);
    expect(
      p.filter((v) => v.y > 14 && Math.abs(v.z) < 16 && Math.abs(v.x) < 2.5).length,
    ).toBeGreaterThan(20);
    expect(p.filter((v) => v.y > 7 && v.y < 8 && Math.abs(v.z) < 16).length).toBeGreaterThan(20);
  });
  it('keeps the fruit sign above the counter sightline', () => {
    const b = new PropBuilder();
    fruitStand(b);
    const p = points(b);
    const sign = p.filter((v) => v.z > 2.59 && Math.abs(v.x) > 1.2);
    expect(Math.min(...sign.map((v) => v.y))).toBeGreaterThan(1.8);
  });
});
