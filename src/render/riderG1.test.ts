import { Color, SRGBColorSpace } from 'three';
import { expect, it } from 'vitest';
import {
  BIKE,
  RACER_STYLE,
  rigFor,
  shinLump,
  upperArmLump,
  UPPER_ARM,
  bodyLump,
} from './riderRound';

const kit = { jersey: 0x2255bb, shorts: 0x222233, helmet: 0xffffff };
for (const far of [false, true]) {
  const d = far ? { sides: 6, step: 2, hems: true, coarse: true } : {};
  it(`G1 socks cover 45–50 percent of the actual shank, far=${far}`, () => {
    const rig = rigFor(0.5),
      g = shinLump(rig, d).build();
    const p = g.getAttribute('position'),
      c = g.getAttribute('color');
    const white = new Color().setHex(0xf6f6f2, SRGBColorSpace);
    let top = 1;
    for (let i = 0; i < p.count; i++)
      if (Math.abs(c.getX(i) - white.r) < 1e-5) top = Math.min(top, -p.getY(i) / rig.shin);
    expect(1 - top).toBeGreaterThanOrEqual(0.45);
    expect(1 - top).toBeLessThanOrEqual(0.5);
  });
  it(`G1 sleeves end just above the elbow, far=${far}`, () => {
    const g = upperArmLump(kit, rigFor(0.5), d).build();
    const p = g.getAttribute('position'),
      c = g.getAttribute('color');
    let end = 0;
    for (let i = 0; i < p.count; i++)
      if (c.getZ(i) > c.getX(i) * 2 || (c.getX(i) > 0.3 && c.getY(i) > 0.3 && c.getZ(i) > 0.3))
        end = Math.max(end, -p.getY(i) / UPPER_ARM);
    expect(end).toBeGreaterThanOrEqual(0.83);
    expect(end).toBeLessThanOrEqual(0.93);
  });
  it(`G1 bars are narrower than the rendered shoulders, far=${far}`, () => {
    const rig = rigFor(0.5),
      g = bodyLump(kit, rig, d).build();
    const p = g.getAttribute('position');
    let width = 0;
    for (let i = 0; i < p.count; i++)
      if (p.getY(i) > 0.35) width = Math.max(width, 2 * Math.abs(p.getX(i)));
    expect(BIKE.barWidth).toBeCloseTo(0.36);
    expect((BIKE.barWidth * rig.bike) / width).toBeLessThan(0.85);
    expect(BIKE.hoodToeIn).toBeCloseTo(10, 1);
  });
}
it('G1 style table records mild legs, slim upper body and toy extremities', () => {
  expect(RACER_STYLE).toMatchObject({
    head: 1.3,
    quad: 1.15,
    glute: 1.1,
    calf: 1.05,
    arm: 1,
    hand: 1.3,
    shoe: 1.15,
  });
  expect(rigFor(0.5).chunkX).toBe(1);
  expect(rigFor(0.5).chunkZ).toBe(1);
});

it('uses the same tall socks and long sleeves on the roadside cycling kit at both LODs', async () => {
  const parts = await import('./personParts');
  for (const d of [parts.NEAR_PARTS, parts.FAR_PARTS]) {
    const c = { skin: 0xcc8855, shirt: kit.jersey, trousers: kit.shorts, cycling: true };
    const g = parts.shinLump(c, false, 0xffffff, 0.4, d).build();
    const p = g.getAttribute('position'),
      colors = g.getAttribute('color');
    let top = 1;
    for (let i = 0; i < p.count; i++)
      if (colors.getX(i) > 0.8 && colors.getY(i) > 0.8) top = Math.min(top, -p.getY(i) / 0.4);
    expect(1 - top).toBeCloseTo(0.48);
    const arm = parts.upperArmLump(c, d).build(),
      ap = arm.getAttribute('position'),
      ac = arm.getAttribute('color');
    let end = 0;
    for (let i = 0; i < ap.count; i++)
      if (ac.getZ(i) > ac.getX(i) * 2 || (ac.getX(i) > 0.3 && ac.getY(i) > 0.3 && ac.getZ(i) > 0.3))
        end = Math.max(end, -ap.getY(i) / 0.31);
    expect(end).toBeCloseTo(0.88);
  }
});

it('keeps hands on the narrowed grips and elbows tucked throughout the pedal stroke', async () => {
  const { createRider } = await import('./actors');
  const { Vector3 } = await import('three');
  for (const grip of ['hoods', 'drops'] as const)
    for (const effort of ['cruising', 'rivet'] as const)
      for (const windUp of [false, true]) {
        const a = createRider(kit, false, 'round', 0.5);
        for (let phase = 0; phase < Math.PI * 2; phase += Math.PI / 6) {
          a.pedal!(phase, { grip, effort, windUp, lean: 0 });
          a.root.updateMatrixWorld(true);
          const j = a.joints!;
          const local = (n: import('three').Object3D) =>
            a.lean.worldToLocal(n.getWorldPosition(new Vector3()));
          for (const i of [0, 1] as const) {
            const hand = local(j.hands[i]),
              shoulder = local(j.upperArms[i]),
              elbow = local(j.foreArms[i]);
            expect(Math.abs(hand.x)).toBeCloseTo(a.rig!.grips[grip][0], 5);
            expect(Math.abs(elbow.x)).toBeLessThanOrEqual(Math.abs(shoulder.x) + 0.012);
          }
        }
      }
});

it('keeps both production LODs within the R3 triangle budgets', async () => {
  const { buildSheetModel, measureModel } = await import('./modelSheetModels');
  const { MODEL_ENTRIES } = await import('./modelSheetPlan');
  const { farParts } = await import('./riderFar');
  const { createRider } = await import('./actors');
  const near = MODEL_ENTRIES.find((e) => e.id === 'racer-near-hoods-0')!;
  expect(measureModel(buildSheetModel(near)).triangles).toBeLessThanOrEqual(5722 * 1.06);
  const far = farParts(createRider(kit, false, 'round', 0.5));
  expect(far.reduce((sum, p) => sum + p.geometry.index!.count / 3, 0)).toBeLessThanOrEqual(
    1058 * 1.05,
  );
});
