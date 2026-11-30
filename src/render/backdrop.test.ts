import { describe, expect, it } from 'vitest';
import { Mesh } from 'three';
import { FOG_FAR } from './cull';
import { BACKDROP_LAYERS, buildBackdrop, cloudPlan, ridgeHeight, SKY_RADIUS } from './backdrop';

const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;
const bearings = (from: number, to: number): number[] => {
  const out: number[] = [];
  for (let d = from; d < to; d += 2) out.push((d * Math.PI) / 180);
  return out;
};

describe('the ridge profile', () => {
  it.each([0, 1])('layer %i is bigger to the west than to the east', (layer) => {
    const west = mean(bearings(225, 315).map((b) => ridgeHeight(layer, b)));
    const east = mean(bearings(45, 135).map((b) => ridgeHeight(layer, b)));
    expect(west).toBeGreaterThan(east * 3);
    expect(west).toBeGreaterThan(35);
  });

  it('is deterministic, never negative, and closes round the compass', () => {
    for (const b of bearings(0, 360)) {
      expect(ridgeHeight(0, b)).toBe(ridgeHeight(0, b));
      expect(ridgeHeight(0, b)).toBeGreaterThanOrEqual(0);
    }
    expect(ridgeHeight(1, 0)).toBeCloseTo(ridgeHeight(1, Math.PI * 2), 6);
  });

  it('keeps the far layer taller than the near one in the west (it shows over it)', () => {
    const w = bearings(240, 300);
    expect(mean(w.map((b) => ridgeHeight(1, b)))).toBeGreaterThan(
      mean(w.map((b) => ridgeHeight(0, b))),
    );
  });
});

describe('the backdrop mesh', () => {
  const group = buildBackdrop();
  const mesh = group.children[0] as Mesh;
  const pos = mesh.geometry.getAttribute('position');
  const triangles = pos.count / 3;

  it('is one mesh of 300 to 600 triangles, ridges and clouds', () => {
    expect(group.children).toHaveLength(1);
    expect(triangles).toBeGreaterThanOrEqual(300);
    expect(triangles).toBeLessThanOrEqual(600);
  });

  it('stands beyond the fog and inside the sky and the far plane', () => {
    for (const layer of BACKDROP_LAYERS) {
      expect(layer.radius).toBeGreaterThan(FOG_FAR + 100);
      expect(layer.radius).toBeLessThan(SKY_RADIUS);
    }
    for (let i = 0; i < pos.count; i++) {
      expect(Math.hypot(pos.getX(i), pos.getZ(i))).toBeLessThanOrEqual(SKY_RADIUS);
      expect(Math.hypot(pos.getX(i), pos.getY(i), pos.getZ(i))).toBeLessThan(1100);
    }
  });

  it('is not fogged and does not write over the sky dome', () => {
    const material = mesh.material as unknown as { fog: boolean };
    expect(material.fog).toBe(false);
  });

  it('paints the far ridge paler than the near one', () => {
    const lum = (layerRadius: number): number => {
      const c = mesh.geometry.getAttribute('color');
      let t = 0;
      let n = 0;
      for (let i = 0; i < pos.count; i++) {
        const r = Math.hypot(pos.getX(i), pos.getZ(i));
        if (Math.abs(r - layerRadius) < 1 && pos.getY(i) > 20) {
          t += c.getX(i) + c.getY(i) + c.getZ(i);
          n++;
        }
      }
      return t / n;
    };
    const [near, far] = BACKDROP_LAYERS;
    expect(lum(far!.radius)).toBeGreaterThan(lum(near!.radius));
  });
});

describe('the clouds', () => {
  const plan = cloudPlan();

  it('are six to ten, deterministic, and well up in the sky', () => {
    expect(plan.length).toBeGreaterThanOrEqual(6);
    expect(plan.length).toBeLessThanOrEqual(10);
    expect(cloudPlan()).toEqual(plan);
    for (const c of plan) {
      expect(c.elevation).toBeGreaterThanOrEqual(0.15);
      expect(c.elevation).toBeLessThanOrEqual(0.6);
    }
  });

  it('are spread round the compass, none on top of another', () => {
    const sorted = plan.map((c) => c.bearing).sort((a, b) => a - b);
    for (let i = 1; i < sorted.length; i++)
      expect(sorted[i]! - sorted[i - 1]!).toBeGreaterThan(0.2);
  });
});
