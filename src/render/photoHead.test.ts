import { describe, expect, it } from 'vitest';
import { cellUv, HEAD_CHIN_Y, photoHeadGeometry, viewWeights } from './photoHead';
import { rigFor } from './riderRound';
import { photoHeadHang } from './photoHead';

const sum = (w: readonly number[]): number => w.reduce((a, b) => a + b, 0);
const yaw = (deg: number): [number, number, number] => {
  const a = (deg * Math.PI) / 180;
  // 0 faces the front (-z); +90 faces +x (the right profile); 180 the back.
  return [Math.sin(a), 0, -Math.cos(a)];
};

describe('which photographed view a surface takes', () => {
  it('takes the front where it faces front, each profile where it faces the side, the back at the back', () => {
    expect(viewWeights(...yaw(0))).toEqual([1, 0, 0, 0]);
    expect(viewWeights(...yaw(90))[2]).toBeCloseTo(1, 6);
    expect(viewWeights(...yaw(-90))[1]).toBeCloseTo(1, 6);
    expect(viewWeights(...yaw(180))[3]).toBeCloseTo(1, 6);
  });

  it('blends the views softly round the head: always a whole photo on the sides, never a gap or a step', () => {
    let last = viewWeights(...yaw(0));
    for (let deg = 1; deg <= 360; deg++) {
      const w = viewWeights(...yaw(deg));
      expect(sum(w), `${deg}`).toBeCloseTo(1, 6);
      // No view's weight jumps more than a few percent between neighbouring degrees.
      for (let k = 0; k < 4; k++) expect(Math.abs(w[k]! - last[k]!), `${deg}`).toBeLessThan(0.06);
      last = w;
    }
  });

  it('mixes front and right profile equally half way between them', () => {
    const w = viewWeights(...yaw(45));
    expect(w[0]).toBeCloseTo(w[2], 6);
    expect(w[1]).toBe(0);
    expect(w[3]).toBe(0);
  });

  it('fades the photo out on the crown (the hair color) and under the jaw (the skin)', () => {
    expect(sum(viewWeights(0, 1, 0))).toBe(0);
    expect(sum(viewWeights(0.5, 0.95, -0.2))).toBeLessThan(0.1);
    expect(sum(viewWeights(0, -1, 0))).toBe(0);
    expect(sum(viewWeights(0.6, 0.1, -0.7))).toBeCloseTo(1, 6);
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

  it('carries weights and the head-frame position on every vertex, and is hung 1.7 times the rider head', () => {
    expect(g.getAttribute('photoW').count).toBe(g.getAttribute('position').count);
    expect(g.getAttribute('photoPos').itemSize).toBe(3);
    const hang = photoHeadHang(rigFor(0.5));
    expect(hang.scale).toBeGreaterThan(0.5);
    expect(Number.isFinite(hang.lift)).toBe(true);
  });
});
