import { realToGame } from '../courseDraft/mapping';
import { lapLength, type CourseDefinition } from '../track/course';

/** Named survey blocks survive the compiler splitting a section into mapping fragments. */
export function nevadaBlock(course: CourseDefinition, name: string, fraction: number): number {
  const sectors = course.sectors.filter((s) => s.name === name);
  if (!sectors.length) throw new Error(`Missing Nevada City block: ${name}`);
  const from = Math.min(...sectors.map((s) => s.realStartM));
  const to = Math.max(...sectors.map((s) => s.realEndM));
  return realToGame(course.sectors, from + (to - from) * fraction);
}

/** Art-directed retail blocks, not surveyed storefront claims. The steep drop stays residential. */
export function nevadaDowntown(course: CourseDefinition, s: number): boolean {
  const length = lapLength(course);
  const at = ((s % length) + length) % length;
  return at < nevadaBlock(course, 'start-climb', 0.6) || at >= nevadaBlock(course, 'last-turns', 0);
}
