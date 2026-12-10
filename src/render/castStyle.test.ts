import { Color, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { buildFigure, POSES, lookOf } from './personBody';
import { BODY, SHOE, headLump, FAR_PARTS } from './personParts';
import { RACER_STYLE, LIMB_RADIUS } from './riderRound';
import { officialFigure } from './props/officials';
import { MOTO } from './motoRound';

it('uses the racer style table for street heads, leg masses and low shoes', () => {
  expect(BODY.head).toBe(RACER_STYLE.head);
  expect(BODY.thigh).toBeCloseTo(LIMB_RADIUS.thigh * RACER_STYLE.quad);
  expect(BODY.calf).toBeCloseTo(LIMB_RADIUS.calf * RACER_STYLE.calf);
  expect(BODY.knee).toBeCloseTo(LIMB_RADIUS.thighKnee * RACER_STYLE.joint);
  expect(SHOE.length).toBeCloseTo(0.25 * RACER_STYLE.shoe);
  expect(SHOE.width).toBeCloseTo(0.085 * RACER_STYLE.shoe);
});
it('varies shoes, faces and street layers through the existing looks', () => {
  const looks = Array.from({ length: 6 }, (_, i) => lookOf(i));
  expect(new Set(looks.map((l) => l.shoe)).size).toBeGreaterThanOrEqual(3);
  expect(new Set(looks.map((l) => l.face)).size).toBeGreaterThanOrEqual(3);
  expect(looks.some((l) => l.hoodie)).toBe(true);
  expect(looks.some((l) => l.sunglasses)).toBe(true);
  expect(looks.some((l) => !l.sunglasses)).toBe(true);
});
for (const far of [false, true])
  it(`marshal ${far} has hard vest edges and a skin neck`, () => {
    const f = officialFigure('marshal', far),
      g = f.geometry;
    const p = g.getAttribute('position'),
      c = g.getAttribute('color'),
      idx = g.index!;
    const yellow = new Color(0xddea24),
      silver = new Color(0xe3e5df);
    const isVest = (i: number) =>
      [yellow.getHex(), silver.getHex()].includes(new Color().fromBufferAttribute(c, i).getHex());
    const [start, end] = f.joints.surfaces.torso;
    let count = 0;
    for (let i = start; i < end; i++)
      if (isVest(i)) {
        count++;
        expect(p.getY(i)).toBeLessThan(f.joints.neckTop.y - 0.13);
      }
    expect(count).toBeGreaterThan(0);
    for (let k = 0; k < idx.count; k += 3) {
      const ids = [idx.getX(k), idx.getX(k + 1), idx.getX(k + 2)];
      if (!ids.every((i) => i >= start && i < end) || !ids.some(isVest)) continue;
      const v = ids.map((i) => new Vector3().fromBufferAttribute(p, i));
      if (v[1]!.clone().sub(v[0]!).cross(v[2]!.clone().sub(v[0]!)).length() < 1e-9) continue;
      expect(new Set(ids.map((i) => new Color().fromBufferAttribute(c, i).getHex())).size).toBe(1);
    }
  });
it('keeps the moto visor visible in side view during the glare', () => {
  expect(MOTO.glareTurn).toBeLessThanOrEqual((25 * Math.PI) / 180);
});

it('face variants change the actual skull width, not just their label', () => {
  const widths = [0, 1, 2].map((face) => {
    const f = buildFigure(POSES.standing, { ...lookOf(0), face });
    const p = f.geometry.getAttribute('position');
    const [a, b] = f.joints.surfaces.head;
    const xs = Array.from({ length: b - a }, (_, i) => p.getX(a + i));
    return Math.max(...xs) - Math.min(...xs);
  });
  expect(Math.max(...widths) / Math.min(...widths)).toBeGreaterThan(1.15);
});
it('the reflective band stays at the same height across LODs', () => {
  const heights = [false, true].map((far) => {
    const f = officialFigure('marshal', far),
      p = f.geometry.getAttribute('position'),
      c = f.geometry.getAttribute('color');
    const ys = Array.from({ length: p.count }, (_, i) => i)
      .filter((i) => new Color().fromBufferAttribute(c, i).getHex() === 0xe3e5df)
      .map((i) => p.getY(i));
    return [Math.min(...ys), Math.max(...ys)];
  });
  expect(heights[0]).toEqual(heights[1]);
});

it('retains a projecting cap brim at the far LOD', () => {
  const g = headLump(0xd09070, { color: 0x332211, cap: 0xffffff }, 'calm', FAR_PARTS).build();
  g.computeBoundingBox();
  expect(g.boundingBox!.min.z).toBeLessThan(-0.13);
});
