import { describe, expect, it } from 'vitest';
import { courseDefinition } from '../track/courses';
import { sceneryFor } from './sceneryRecipes';
import { zoneAt } from './sceneryZones';

describe('Pescadero scenery', () => {
  it('covers the compiler sectors with a wrapping table', () => {
    const course = courseDefinition('pescadero');
    const table = sceneryFor(course);
    expect(table.wraps).toBe(true);
    expect(table.zones.map((z) => [z.from, z.to])).toEqual(
      course.sectors.map((s) => [s.gameStart, s.gameEnd]),
    );
  });
  it('uses evergreen forest substitutes on both Stage climbs and Haskins, open farms near the coast', () => {
    const table = sceneryFor(courseDefinition('pescadero'));
    for (const s of [550, 1300, 4200, 5000]) {
      const { recipe } = zoneAt(table, s);
      expect(recipe.id).toBe('pescadero-forest');
      expect(recipe.trees.mix.grayPine).toBeGreaterThan(0);
      expect(recipe.trees.density).toBeGreaterThan(1);
    }
    for (const s of [200, 1900, 7100]) {
      const { recipe } = zoneAt(table, s);
      expect(recipe.id).toBe('pescadero-farmland');
      expect(recipe.ground).toBe('fieldPatchwork');
      expect(recipe.trees.density).toBeLessThan(0.5);
    }
  });
});
