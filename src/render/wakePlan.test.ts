import { describe, expect, it } from 'vitest';
import { draftReduction, NO_SHELTER, shelterOf, TUNING, type Shelter } from '../sim';
import { CHEVRONS, wakePlan, wakeVertices } from './wakePlan';

const shelters: readonly [string, Shelter][] = [
  ['calm', NO_SHELTER],
  ['crosswind to the right', shelterOf(20, 0, 5)],
  ['crosswind to the left', shelterOf(20, 0, -5)],
  ['a hard crosswind', shelterOf(12, 0, 12)],
  ['a headwind', shelterOf(18, 6, 0)],
  ['a tailwind', shelterOf(24, -6, 0)],
  ['a headwind and a crosswind', shelterOf(18, 5, 4)],
];

describe('the drawn draft arrows', () => {
  it.each(shelters)('sit inside the shelter the rules give (%s)', (_name, shelter) => {
    for (const c of wakePlan(shelter)) {
      // The leader is at lateral -x from a rider standing at (x, z) behind it.
      expect(draftReduction(c.z, -c.x, TUNING.draft, shelter), `centre at ${c.z}`).toBeGreaterThan(
        0,
      );
      for (const side of [-1, 1]) {
        const edge = draftReduction(c.z, -(c.x + side * c.half), TUNING.draft, shelter);
        expect(edge, `edge ${side} at ${c.z}`).toBeGreaterThan(0);
      }
    }
  });

  it('are the old straight strip in calm air', () => {
    const plan = wakePlan(NO_SHELTER);
    expect(plan).toHaveLength(CHEVRONS);
    expect(plan.every((c) => c.x === 0)).toBe(true);
    expect(plan[0]?.z).toBeCloseTo(1.5, 12);
    expect(plan[CHEVRONS - 1]?.z).toBeCloseTo(7.1, 12);
  });

  it('trail downwind: toward the right when the wind blows right, and the mirror image on the left', () => {
    const right = wakePlan(shelterOf(20, 0, 5));
    const left = wakePlan(shelterOf(20, 0, -5));
    right.forEach((c, i) => {
      expect(c.x).toBeGreaterThan(0);
      expect(left[i]?.x).toBeCloseTo(-c.x, 12);
    });
    // And the further back, the further across: the strip leans.
    expect((right[4]?.x ?? 0) / (right[4]?.z ?? 1)).toBeCloseTo(shelterOf(20, 0, 5).shear, 12);
  });

  it('are longer into a headwind and shorter with a tailwind', () => {
    const reach = (s: Shelter): number => wakePlan(s)[CHEVRONS - 1]?.z ?? 0;
    expect(reach(shelterOf(18, 6, 0))).toBeGreaterThan(reach(NO_SHELTER));
    expect(reach(shelterOf(24, -6, 0))).toBeLessThan(reach(NO_SHELTER));
  });

  it('make the same vertices the plan describes: three corners per triangle, two arms a chevron', () => {
    const vertices = wakeVertices(shelterOf(20, 0, 5));
    expect(vertices).toHaveLength(CHEVRONS * 2 * 6 * 3);
  });

  it.each(shelters)("draws every vertex inside the shelter's width (%s)", (_name, shelter) => {
    const half =
      TUNING.draft.maxLateral * (1 - TUNING.wind.narrowAtFullShear * Math.abs(shelter.shear));
    const v = wakeVertices(shelter);
    for (let i = 0; i < v.length; i += 3) {
      const x = v[i] as number;
      const z = v[i + 2] as number;
      // Lateral distance from the shelter's centre line at THIS vertex's depth.
      expect(Math.abs(x - shelter.shear * z), `vertex ${i / 3}`).toBeLessThan(half);
    }
  });
});
