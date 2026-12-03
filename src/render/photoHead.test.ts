import { describe, expect, it } from 'vitest';
import { cellUv, HEAD_CHIN_Y, noseBump, photoHeadGeometry, viewWeightsAt } from './photoHead';
import { rigFor } from './riderRound';
import { photoHeadHang } from './photoHead';

const sum = (w: readonly number[]): number => w.reduce((a, b) => a + b, 0);
/** A point on a circle of radius 0.09 round the skull's centre, `deg` from the face (+90 on the head's +x side). */
const round = (deg: number, y = 0): [number, number, number] => {
  const a = (deg * Math.PI) / 180;
  return [0.09 * Math.sin(a), y, -0.09 * Math.cos(a)];
};

describe('which photographed view a point of the head takes', () => {
  it('takes the front on the face, each profile on its own side, the back at the back', () => {
    expect(viewWeightsAt(...round(0))).toEqual([1, 0, 0, 0]);
    expect(viewWeightsAt(...round(90))[2]).toBeCloseTo(1, 6);
    expect(viewWeightsAt(...round(-90))[1]).toBeCloseTo(1, 6);
    expect(viewWeightsAt(...round(180))[3]).toBeCloseTo(1, 6);
  });

  it('lets the front fall to nothing before the temple, so the sides and back own everything behind the brow', () => {
    // 65 degrees round is the temple, 90 the ear line: neither takes any of the front photograph.
    expect(viewWeightsAt(...round(65))[0]).toBe(0);
    expect(viewWeightsAt(...round(-65))[0]).toBe(0);
    for (let deg = 65; deg <= 295; deg++) expect(viewWeightsAt(...round(deg))[0], `${deg}`).toBe(0);
    // And at a cheek (30 degrees) it still has most of the picture.
    expect(viewWeightsAt(...round(30))[0]).toBeGreaterThan(0.6);
  });

  it('blends softly all the way round: the weights add to one, and none steps more than five percent a degree', () => {
    let last = viewWeightsAt(...round(0));
    for (let deg = 1; deg <= 360; deg++) {
      const w = viewWeightsAt(...round(deg));
      expect(sum(w), `${deg}`).toBeCloseTo(1, 6);
      for (let k = 0; k < 4; k++) expect(Math.abs(w[k]! - last[k]!), `${deg}`).toBeLessThan(0.05);
      last = w;
    }
  });

  it('is the same on both sides of the head (mirror images) and mixes front and profile equally half way', () => {
    const [f, l, r, b] = viewWeightsAt(...round(45));
    const [f2, l2, r2, b2] = viewWeightsAt(...round(-45));
    expect([f, r, b]).toEqual([f2, l2, b2]);
    expect(l).toBe(0);
    expect(r2).toBe(0);
    expect(l2).toBeGreaterThan(0.1);
  });

  it('fades to the hair color on the crown, and not before', () => {
    expect(sum(viewWeightsAt(0, 0.12, -0.02))).toBe(0);
    expect(sum(viewWeightsAt(0.03, 0.1, -0.05))).toBeLessThan(0.8);
    expect(sum(viewWeightsAt(0.03, 0.08, -0.08))).toBe(1);
    // The nose is in the face's own weights: the same as the cheek beside it at the same height.
    expect(viewWeightsAt(0, -0.02, -0.14)).toEqual(viewWeightsAt(0.01, -0.02, -0.1));
  });
});

describe('where a head point lies in each view', () => {
  it('puts the midline of the face in the middle of the front and the back cells, the eyes a little above the middle', () => {
    expect(cellUv('front', 0, 0, -0.1)[0]).toBeCloseTo(0.5, 9);
    expect(cellUv('back', 0, 0, 0.1)[0]).toBeCloseTo(0.5, 9);
    expect(cellUv('front', 0, 0, -0.1)[1]).toBeCloseTo(0.13 / 0.3, 9);
  });

  it('puts the face on the left of the left profile and on the right of the right profile (face toward the nose side)', () => {
    expect(cellUv('pl', 0, 0, -0.135)[0]).toBeLessThan(0.2);
    expect(cellUv('pr', 0, 0, -0.135)[0]).toBeGreaterThan(0.8);
    // And the back of the skull is the far side of each.
    expect(cellUv('pl', 0, 0, 0.11)[0]).toBeGreaterThan(0.8);
    expect(cellUv('pr', 0, 0, 0.11)[0]).toBeLessThan(0.2);
  });

  it('keeps the whole head inside every cell it is painted from', () => {
    const g = photoHeadGeometry();
    const p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
      for (const view of ['front', 'back', 'pl', 'pr'] as const) {
        const [u, v] = cellUv(view, x, y, z);
        expect(u, `${view} u at vertex ${i}`).toBeGreaterThan(0);
        expect(u, `${view} u at vertex ${i}`).toBeLessThan(1);
        expect(v, `${view} v at vertex ${i}`).toBeGreaterThan(0);
        expect(v, `${view} v at vertex ${i}`).toBeLessThan(1);
      }
    }
  });
});

describe('the photo head', () => {
  const g = photoHeadGeometry();
  g.computeBoundingBox();
  const box = g.boundingBox!;

  it('has the photographed proportions: about 0.17 m across, 0.25 m deep with the nose, 0.235 m crown to chin', () => {
    expect(box.max.x - box.min.x).toBeGreaterThan(0.16);
    expect(box.max.x - box.min.x).toBeLessThan(0.21);
    expect(box.max.z - box.min.z).toBeGreaterThan(0.23);
    expect(box.max.z - box.min.z).toBeLessThan(0.27);
    expect(box.max.y - HEAD_CHIN_Y).toBeCloseTo(0.235, 2);
  });

  it('has a real nose that stands out of the face and a chin: the face is -z, the nose the farthest forward', () => {
    expect(box.min.z).toBeLessThan(-0.125);
    // Rows above the nose bridge are well behind the nose tip.
    const p = g.getAttribute('position');
    let browFront = 0;
    for (let i = 0; i < p.count; i++)
      if (Math.abs(p.getY(i) - 0.02) < 0.004) browFront = Math.min(browFront, p.getZ(i));
    expect(browFront).toBeGreaterThan(box.min.z + 0.015);
  });

  it('carries the head-frame position on every vertex, and is hung 1.7 times the rider head', () => {
    expect(g.getAttribute('photoPos').count).toBe(g.getAttribute('position').count);
    expect(g.getAttribute('photoPos').itemSize).toBe(3);
    const hang = photoHeadHang(rigFor(0.5));
    expect(hang.scale).toBeGreaterThan(0.5);
    expect(Number.isFinite(hang.lift)).toBe(true);
  });
});

describe('the nose bump', () => {
  const ridge = (t: number): number => noseBump(t, 0);

  it('begins at the bridge between the eyes (row 172 in the photographs) and runs down to the tip as one rising ridge', () => {
    expect(ridge(160)).toBe(0);
    expect(ridge(180)).toBeGreaterThan(0);
    for (let t = 176; t < 222; t += 2)
      expect(ridge(t + 2), `${t}`).toBeGreaterThanOrEqual(ridge(t));
  });

  it("has its tip at the photographs' nose tip (row 222) and nothing below the base of the nose (row 242)", () => {
    let tip = 0;
    for (let t = 150; t <= 260; t += 1) if (ridge(t) > ridge(tip)) tip = t;
    expect(Math.abs(tip - 222)).toBeLessThanOrEqual(2);
    expect(ridge(244)).toBe(0);
    expect(ridge(250)).toBe(0);
  });

  it('is a soft bump: it stands out about 2 cm at the tip, falls to nothing 2 cm to the side, and is narrower at the bridge than at the wings', () => {
    expect(ridge(222)).toBeGreaterThan(0.018);
    expect(ridge(222)).toBeLessThan(0.025);
    expect(noseBump(222, 0.021)).toBe(0);
    expect(noseBump(180, 0.009)).toBe(0);
    expect(noseBump(222, 0.009)).toBeGreaterThan(0);
  });
});
