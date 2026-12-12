import { describe, expect, it } from 'vitest';
import { Color, Mesh } from 'three';
import { courseDefinition } from '../track/courses';
import { atmosphereAt } from './pescaderoLook';
import { FOG_FAR } from './cull';
import { ELEVATOR_HEIGHT, HORIZON, HORIZON_RADIUS } from './horizonLandmarks';
import {
  BACKDROP_LAYERS,
  BACKDROP_PROFILES,
  backdropGeometry,
  buildBackdrop,
  cloudPlan,
  layerAt,
  ridgeHeight,
  SKY_RADIUS,
} from './backdrop';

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

  it('is one mesh of 700 to 1600 triangles, ridges, clouds and the horizon landmarks', () => {
    expect(group.children).toHaveLength(1);
    expect(triangles).toBeGreaterThanOrEqual(700);
    expect(triangles).toBeLessThanOrEqual(1600);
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
    const [near, mid, far] = BACKDROP_LAYERS;
    expect(lum(far!.radius)).toBeGreaterThan(lum(mid!.radius));
    expect(lum(mid!.radius)).toBeGreaterThan(lum(near!.radius));
  });
});

describe('three ridges to a country', () => {
  it('overlap with different heights, values and silhouettes, the far one tallest and palest', () => {
    for (const t of [0, 1]) {
      const heights = [0, 1, 2].map((l) => mean(bearings(0, 360).map((b) => ridgeHeight(l, b, t))));
      expect(heights[0]!).toBeLessThan(heights[1]!);
      expect(heights[1]!).toBeLessThan(heights[2]!);
      const tops = [0, 1, 2].map((l) => layerAt(l, t).top);
      expect(new Set(tops).size).toBe(3);
    }
    // Different lines: at a quarter of the bearings the three do not rise and fall together.
    const line = (l: number): number[] => bearings(0, 360).map((b) => ridgeHeight(l, b, 1));
    const same = line(0).filter(
      (h, i) =>
        Math.sign(h - line(0)[(i + 1) % 180]!) === Math.sign(line(1)[i]! - line(1)[(i + 1) % 180]!),
    );
    expect(same.length).toBeLessThan(150);
  });

  it('is gold-green in front, gray-green in the middle and pale blue-gray behind on the hills', () => {
    const [near, mid, far] = [0, 1, 2].map((l) => layerAt(l, 1).top);
    const ch = (c: number, sh: number): number => (c >> sh) & 255;
    expect(ch(near!, 16)).toBeGreaterThan(ch(near!, 0) + 40);
    expect(Math.abs(ch(mid!, 16) - ch(mid!, 0))).toBeLessThan(40);
    expect(ch(far!, 0)).toBeGreaterThanOrEqual(ch(far!, 16));
    expect(ch(far!, 0) + ch(far!, 8)).toBeGreaterThan(ch(mid!, 0) + ch(mid!, 8));
  });
});

describe('the clouds', () => {
  const plan = cloudPlan();

  it('are six to ten, deterministic, and well up in the sky', () => {
    expect(plan.length).toBeGreaterThanOrEqual(6);
    expect(plan.length).toBeLessThanOrEqual(10);
    expect(cloudPlan()).toEqual(plan);
    for (const c of plan) {
      expect(c.elevation).toBeGreaterThanOrEqual(0.1);
      expect(c.elevation).toBeLessThanOrEqual(0.35);
    }
  });

  it('are spread round the compass, none on top of another', () => {
    const sorted = plan.map((c) => c.bearing).sort((a, b) => a - b);
    for (let i = 1; i < sorted.length; i++)
      expect(sorted[i]! - sorted[i - 1]!).toBeGreaterThan(0.2);
  });
});

describe('the two backdrop profiles', () => {
  const east = bearings(45, 135);
  const all = bearings(0, 360);

  it('has a valley (long low ridge west, flat east) and hills (nearer, taller, both sides)', () => {
    expect(Object.keys(BACKDROP_PROFILES).sort()).toEqual(['hills', 'valley']);
    const eastValley = mean(east.map((b) => ridgeHeight(0, b, 0)));
    const eastHills = mean(east.map((b) => ridgeHeight(0, b, 1)));
    expect(eastHills).toBeGreaterThan(eastValley * 5);
    expect(eastHills).toBeGreaterThan(40);
    expect(layerAt(0, 1).radius).toBeLessThan(layerAt(0, 0).radius);
    expect(mean(all.map((b) => ridgeHeight(1, b, 1)))).toBeGreaterThan(
      mean(all.map((b) => ridgeHeight(1, b, 0))) * 1.5,
    );
  });

  it('paints the hills greener and more gold than the valley haze', () => {
    const warm = (c: number): number => ((c >> 8) & 255) - (c & 255);
    expect(warm(layerAt(0, 1).top)).toBeGreaterThan(warm(layerAt(0, 0).top) + 20);
  });

  it('blends smoothly between them', () => {
    const half = layerAt(0, 0.5);
    expect(half.radius).toBeCloseTo((layerAt(0, 0).radius + layerAt(0, 1).radius) / 2, 6);
    expect(ridgeHeight(0, 1, 0.5)).toBeGreaterThan(
      Math.min(ridgeHeight(0, 1, 0), ridgeHeight(0, 1, 1)),
    );
  });

  it.each([0, 0.25, 0.5, 1])(
    'keeps 700 to 1600 triangles inside the fog and sky limits at blend %f',
    (t) => {
      const g = backdropGeometry(t);
      const pos = g.getAttribute('position');
      expect(pos.count / 3).toBeGreaterThanOrEqual(700);
      expect(pos.count / 3).toBeLessThanOrEqual(1600);
      for (const layer of [layerAt(0, t), layerAt(1, t), layerAt(2, t)]) {
        expect(layer.radius).toBeGreaterThan(FOG_FAR + 100);
        expect(layer.radius).toBeLessThan(SKY_RADIUS);
      }
      for (let i = 0; i < pos.count; i++) {
        expect(Math.hypot(pos.getX(i), pos.getY(i), pos.getZ(i))).toBeLessThan(1100);
      }
    },
  );
});

describe('the horizon landmarks', () => {
  it('stand past the fog and before the nearest ridge, in front of the sky dome', () => {
    expect(HORIZON_RADIUS).toBeGreaterThan(FOG_FAR + 100);
    for (const blend of [0, 1]) expect(HORIZON_RADIUS).toBeLessThan(layerAt(0, blend).radius);
    expect(HORIZON_RADIUS).toBeLessThan(SKY_RADIUS);
  });

  it('are two grain elevators and two water towers tall enough to read, four farm clusters and a ridge-line of oaks', () => {
    expect(ELEVATOR_HEIGHT).toBeGreaterThanOrEqual(60);
    expect(HORIZON.filter((h) => h.kind === 'elevator')).toHaveLength(2);
    expect(HORIZON.filter((h) => h.kind === 'tower')).toHaveLength(2);
    expect(HORIZON.filter((h) => h.kind === 'farm')).toHaveLength(4);
    expect(HORIZON.filter((h) => h.kind === 'oak').length).toBeGreaterThanOrEqual(12);
  });
});

describe('the coastal horizon', () => {
  it('lowers only the ocean-facing ridge, blending without hiding the clouds or inland country', () => {
    const sea = -Math.PI / 2;
    const normal = ridgeHeight(0, sea, 0);
    expect(ridgeHeight(0, sea, 0, { amount: 1, bearing: sea })).toBe(-8);
    expect(ridgeHeight(0, sea, 0, { amount: 0.5, bearing: sea })).toBeCloseTo((normal - 8) / 2);
    expect(ridgeHeight(0, sea + Math.PI, 0, { amount: 1, bearing: sea })).toBe(
      ridgeHeight(0, sea + Math.PI, 0),
    );
    const clouds = (g: ReturnType<typeof backdropGeometry>) => {
      const p = g.getAttribute('position');
      return Array.from(p.array).slice(-cloudPlan().length * 16 * 3 * 3);
    };
    expect(clouds(backdropGeometry(0, { amount: 1, bearing: sea }))).toEqual(
      clouds(backdropGeometry(0, { amount: 0, bearing: sea })),
    );
  });
});

it('matches the ocean horizon to the water fog so the far water edge cannot show', () => {
  const geometry = backdropGeometry(0, { amount: 1, bearing: -Math.PI / 2 });
  const p = geometry.getAttribute('position');
  const c = geometry.getAttribute('color');
  const fog = new Color(atmosphereAt(courseDefinition('pescadero'), 2500).color);
  let seen = 0;
  for (let i = 0; i < p.count; i++) {
    if (p.getX(i) < -650 && Math.abs(p.getZ(i)) < 100 && p.getY(i) < 0) {
      expect(c.getX(i)).toBeCloseTo(fog.r, 5);
      expect(c.getY(i)).toBeCloseTo(fog.g, 5);
      expect(c.getZ(i)).toBeCloseTo(fog.b, 5);
      seen++;
    }
  }
  expect(seen).toBeGreaterThanOrEqual(9);
});

it('uses a dark, densely serrated forest horizon only when requested', () => {
  const ordinary = backdropGeometry(1);
  const forest = backdropGeometry(1, undefined, true);
  expect(forest.getAttribute('position').count).toBeGreaterThan(
    ordinary.getAttribute('position').count * 2,
  );
  expect(Array.from(forest.getAttribute('position').array).every(Number.isFinite)).toBe(true);
  ordinary.dispose();
  forest.dispose();
});

it('keeps forest ridges above eye level at Nevada City elevation', async () => {
  const { backdropBaseHeight } = await import('./backdrop');
  const forest = backdropGeometry(1, undefined, true);
  const p = forest.getAttribute('position');
  const highest = Math.max(...Array.from({ length: p.count }, (_, i) => p.getY(i)));
  expect(backdropBaseHeight(780, true) + highest).toBeGreaterThan(900);
  expect(backdropBaseHeight(780, false)).toBe(546);
});
