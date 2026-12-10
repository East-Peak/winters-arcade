import { Vector3, Mesh } from 'three';
import { expect, it } from 'vitest';
import {
  BIKE,
  buildRoundBody,
  rigFor,
  shoeLump,
  glassesLump,
  bodyLump,
  upperArmLump,
  thighLump,
} from './riderRound';

const kit = { jersey: 0x2255bb, shorts: 0x222233, helmet: 0xffffff };
it('keeps rendered hood tops under 35 mm above the bar and bodies short', () => {
  for (const style of [0, 0.5, 1]) {
    const p = (
      buildRoundBody(kit, style).lean.getObjectByName('frame') as Mesh
    ).geometry.getAttribute('position');
    let top = -Infinity;
    for (let i = 0; i < p.count; i++)
      if (Math.abs(p.getX(i)) > 0.12 && p.getZ(i) < BIKE.barClamp[1] - 0.025)
        top = Math.max(top, p.getY(i));
    expect(top - BIKE.barClamp[0] - BIKE.topsSection[1] / 2).toBeLessThanOrEqual(0.035);
  }
  expect(BIKE.hoodLength / (BIKE.hornHeight + 0.013)).toBeCloseTo(1.6, 1);
  expect(BIKE.hoodLength).toBeLessThan(0.08);
});
it('keeps 700c wheels and a 56 cm frame at rider scale at every style', () => {
  for (const style of [0, 0.5, 1]) {
    const rig = rigFor(style);
    expect(BIKE.wheelRadius * 2 * rig.bike).toBeCloseTo(0.68);
    expect(BIKE.wheelbase * rig.bike).toBeCloseTo(0.992);
  }
});
for (const coarse of [false, true]) {
  const d = coarse ? { sides: 6, step: 2, hems: true, coarse: true } : {};
  it(`has an instep and round toe upper, coarse=${coarse}`, () => {
    const g = shoeLump(rigFor(0.5), d).build();
    g.computeBoundingBox();
    const s = g.boundingBox!.getSize(new Vector3());
    expect(s.y / s.z).toBeGreaterThan(0.31);
    expect(s.y / s.z).toBeLessThan(0.35);
    const p = g.getAttribute('position');
    let toeTop = -Infinity;
    for (let i = 0; i < p.count; i++)
      if (p.getZ(i) < -0.14 * 1.15 && p.getZ(i) > -0.19 * 1.15)
        toeTop = Math.max(toeTop, p.getY(i));
    expect(toeTop).toBeGreaterThan(-0.04);
  });
  it(`has a dark shield for every kit, coarse=${coarse}`, () => {
    for (const helmet of [0xffffff, 0xffcc22, 0x222222]) {
      const c = glassesLump({ ...kit, helmet }, coarse)
        .build()
        .getAttribute('color');
      for (let i = 0; i < c.count; i++)
        expect(Math.max(c.getX(i), c.getY(i), c.getZ(i))).toBeLessThan(0.12);
    }
  });
  it(`shows contrasting kit panels on both sides and hems, coarse=${coarse}`, () => {
    const rig = rigFor(0.5);
    for (const make of [bodyLump, upperArmLump, thighLump]) {
      const g = make(kit, rig, d).build(),
        p = g.getAttribute('position'),
        c = g.getAttribute('color');
      for (const side of [-1, 1]) {
        let found = false;
        for (let i = 0; i < p.count; i++)
          if (p.getX(i) * side > 0.02 && c.getX(i) > 0.3 && c.getY(i) > 0.3 && c.getZ(i) > 0.3)
            found = true;
        expect(found).toBe(true);
      }
    }
  });
}

it('keeps the quad belly through mid-thigh rather than a straight taper', () => {
  const rig = rigFor(0.5),
    p = thighLump(kit, rig).build().getAttribute('position');
  const depth = (t: number): number => {
    let lo = Infinity,
      hi = -Infinity;
    for (let i = 0; i < p.count; i++)
      if (Math.abs(p.getY(i) + rig.thigh * t) < 1e-5) {
        lo = Math.min(lo, p.getZ(i));
        hi = Math.max(hi, p.getZ(i));
      }
    return hi - lo;
  };
  expect(depth(0.5)).toBeGreaterThan(depth(0.3) * 0.94);
  expect(depth(0.7)).toBeLessThan(depth(0.5) * 0.86);
});
