import { describe, expect, it } from 'vitest';
import { courseDefinition } from '../track';
import { GROUND_COLORS, groundColor } from './groundPalettes';
import { treeDistantLump, treeLump } from './props/treeKit';
import { sceneryFor } from './sceneryRecipes';
import { LOOKS, SPRING_LOOKS } from './trees';

const channel = (c: number, shift: number): number => (c >> shift) & 255;
const isGreen = (c: number): boolean =>
  channel(c, 8) > channel(c, 16) + 8 && channel(c, 8) > channel(c, 0) + 30;

/** The mean color of a lump's vertices, as 0 to 1 red, green, blue. */
function mean(geometry: { getAttribute(n: string): { array: ArrayLike<number> } }): number[] {
  const a = geometry.getAttribute('color').array;
  const sum = [0, 0, 0];
  for (let i = 0; i < a.length; i++) sum[i % 3]! += a[i]!;
  return sum.map((v) => v / (a.length / 3));
}

describe('the spring look of Berkeley Hills', () => {
  it('has green hill grass: base, pale, deep and the folds all green; the dry palettes are not', () => {
    for (const c of GROUND_COLORS.springGrass.filter((_, i) => i !== 3))
      expect(isGreen(c)).toBe(true);
    expect(isGreen(GROUND_COLORS.hillGrass[0]!)).toBe(false);
    expect(isGreen(GROUND_COLORS.dryGold[0]!)).toBe(false);
  });

  it('paints green ground wherever it is asked, bar the steep faces', () => {
    for (let k = 0; k < 200; k++) {
      expect(isGreen(groundColor('springGrass', k * 13.7, k * 7.3 + 5, 0.97))).toBe(true);
    }
  });

  it('plants darker green oaks than the dry ones', () => {
    for (const kind of ['valleyOak', 'foothillOak'] as const) {
      const spring = SPRING_LOOKS[kind]!;
      for (const [i, tint] of spring.tints.entries()) {
        expect(isGreen(tint.top), kind).toBe(true);
        expect(tint.top, kind).not.toBe(LOOKS[kind].tints[i]!.top);
      }
    }
    expect(SPRING_LOOKS.orchard).toBeUndefined();
  });

  it('draws a tree in spring leaf greener than the same tree dry, near and far', () => {
    for (const kind of ['valleyOak', 'foothillOak'] as const) {
      const dry = mean(treeLump(kind, 0, 1, true).build());
      const wet = mean(treeLump(kind, 0, 1, true, true).build());
      expect(wet[1]! - wet[0]!, kind).toBeGreaterThan(dry[1]! - dry[0]!);
      const dryFar = mean(treeDistantLump(kind, 0, 1).build());
      const wetFar = mean(treeDistantLump(kind, 0, 1, true).build());
      expect(wetFar[1]! - wetFar[0]!, kind).toBeGreaterThan(dryFar[1]! - dryFar[0]!);
    }
  });

  it('asks for all of it in Berkeley’s zone and in no other course’s', () => {
    const [zone] = sceneryFor(courseDefinition('berkeley')).zones;
    expect(zone!.recipe.ground).toBe('springGrass');
    expect(zone!.recipe.trees.spring).toBe(true);
    for (const id of ['winters', 'slice'] as const) {
      for (const z of sceneryFor(courseDefinition(id)).zones) {
        expect(z.recipe.ground).not.toBe('springGrass');
        expect(z.recipe.trees.spring).toBeUndefined();
      }
    }
  });
});
